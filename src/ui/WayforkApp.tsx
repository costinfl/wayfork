import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { TRIPS } from "../data";
import { createLocalStorageStore } from "../data/localStorageStore";
import { mergeWithBuiltins, migrateLocalTrips, TripConflictError, tripsEqual } from "../data/repository";
import type { TripStore } from "../data/repository";
import {
  listV1Backups,
  migrateStoredTrips,
  pacedGeocoder,
  type StoreMigrationResult,
} from "../data/migrateStore";
import { searchNear } from "../domain/geocode";
import {
  fetchReachableStops,
  REACH_BANDS,
  reachBands,
  type ReachBand,
  type ReachMode,
} from "../domain/reach";
import type { NearGeocoder } from "../domain/migrate";
import { slotMarkerNumbers } from "../domain/geometry";
import { mergeTrip } from "../domain/merge";
import { createAuthClient } from "../data/supabaseAuth";
import type { AuthClient, Session } from "../data/supabaseAuth";
import { ADMIN_EMAIL, SUPABASE_CONFIG } from "../data/supabaseConfig";
import { createSupabaseStore } from "../data/supabaseStore";
import { convert, money, RATES_EUR } from "../domain/currency";
import type { RateMatrix } from "../domain/currency";
import { computeBalances, settle } from "../domain/ledger";
import { needsTransport, openCount, tripReadiness, type ReadinessItem } from "../domain/readiness";
import {
  insertSlotAfter,
  setSlotPlace,
  moveSlot,
  moveSlotTo,
  guessPlace,
  newId,
  newUid,
  nextDate,
  removeDay,
  removeExpense,
  removeSlot,
  removeVariant,
  starterSlot,
  upsertDay,
  upsertExpense,
  upsertSlot,
  upsertVariant,
} from "../domain/mutate";
import { estimateLeg } from "../domain/route";
import { reversePlace } from "../domain/geocode";
import { fetchTransitPlans, previousPlace, rideSummary, transitItineraryToVariant, type TransitItinerary } from "../domain/transit";
import { fetchTimeZone, slotDeparture } from "../domain/departure";
import { weekdayOf } from "../domain/openingHours";
import { mapsLink } from "../domain/directions";
import { tripSlotTitle, tripToVariant } from "../domain/liveTransit";
import DiscoverPanel, { anchorSlot } from "./DiscoverPanel";
import type { DiscoverQuery } from "./DiscoverPanel";
import { fetchRatesEUR } from "../domain/rates";
import { scaffoldMismatches } from "../domain/scaffold";
import { computeSchedule } from "../domain/schedule";
import { fmtDur, fmtOffset, fmtTime } from "../domain/time";
import { fetchDayWeather, RAIN_RISK_THRESHOLD } from "../domain/weather";
import type { DayWeather } from "../domain/weather";
import type { CurrencyView, Day, ExpenseItem, ItinerarySlot, Place, Trip, VariantNode } from "../domain/types";
import { validateTrip } from "../domain/validate";
import { CheckpointBanner } from "./CheckpointBanner";
import { Tour } from "./Tour";
import { IdeasPanel } from "./IdeasPanel";
import { ExplorePanel, SearchView } from "./ExplorePanel";
import { PrintTrip } from "./PrintTrip";
import { GoPanel, type Me } from "./GoPanel";
import { snapshotMap } from "./map/snapshot";
import { hasBeenWelcomed, markWelcomed, Welcome } from "./Welcome";
import { DayForm } from "./DayForm";
import { EstBadge } from "./EstBadge";
import { ExpenseForm } from "./ExpenseForm";
import { SlotForm } from "./SlotForm";
import { TripForm } from "./TripForm";
import { StepChip } from "./StepChip";
import { C, mono } from "./theme";
import { createCollabClient } from "../data/collab";
import type { MyMembership, TripInvite, TripMember, TripRole } from "../data/collab";
import { AuthBar } from "./AuthBar";
import AdminPanel from "./AdminPanel";
import { InvitesInbox } from "./InvitesInbox";
import { SharePanel } from "./SharePanel";
import { MigrationBanner, V2MigrationBanner } from "./MigrationBanner";
import { NewTripWizard } from "./NewTripWizard";
import { SyncNotice } from "./SyncNotice";
import { UploadTrip } from "./UploadTrip";
import type { AddTripResult } from "./UploadTrip";
import { VariantCard } from "./VariantCard";
import { VariantForm } from "./VariantForm";
import { WeatherBadge } from "./WeatherBadge";
import type { MapFocus, ReachOverlay } from "./map/TripMap";
import type { UseTripRequest } from "./map/VehicleCard";
import { SideSheet, useSheet } from "./SideSheet";
import { PlannerTabs, TripHeader, type PlannerTab } from "./TripHeader";
import { Menu, type MenuItem } from "./Menu";

// MapLibre + its CSS load with the map chunk only (kept out of the entry
// bundle). See map/TripMap.tsx.
const TripMap = lazy(() => import("./map/TripMap"));

// Reactive media query — drives the timeline/map two-column split. Guards
// against environments without matchMedia (jsdom).

// Save every v1 original kept by the migration pass as one JSON file.
function downloadV1Backups() {
  const backups = listV1Backups();
  const docs = Object.fromEntries(
    Object.entries(backups).map(([uid, raw]) => {
      try {
        return [uid, JSON.parse(raw)];
      } catch {
        return [uid, raw];
      }
    })
  );
  const url = URL.createObjectURL(new Blob([JSON.stringify(docs, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "wayfork-v1-backup.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// A trip's client identity: its surrogate uid, falling back to the logical id
// for any fixture predating it (production trips always carry a uid). Keying
// selection by uid keeps trips distinct even once they can be shared across
// accounts, where logical ids may repeat.
const uidOf = (t: Trip): string => t.uid ?? t.id;

// Background sync cadence: how often a signed-in session re-polls the account
// store so edits made on another device appear here.
const SYNC_INTERVAL_MS = 15000;
// After a local write, ignore poll results briefly so an in-flight save's stale
// read can't momentarily revert the optimistic update.
const SYNC_WRITE_GRACE_MS = 4000;

const DEFAULT_LOCAL_STORE = createLocalStorageStore();
// Refines migrated v1 slot places (Photon, paced to its ~1 req/s fair use).
const DEFAULT_GEOCODE: NearGeocoder = pacedGeocoder((q, near) => searchNear(q, near));
// Auth + per-user remote store. Signed-in requests carry the user's JWT so
// row-level security scopes trips to their account; signed-out users stay on
// localStorage and never consult the remote store.
const DEFAULT_AUTH = SUPABASE_CONFIG.url ? createAuthClient(SUPABASE_CONFIG) : null;
const DEFAULT_REMOTE_STORE = DEFAULT_AUTH
  ? createSupabaseStore(
      SUPABASE_CONFIG,
      fetch,
      () => DEFAULT_AUTH.getAccessToken(),
      async () => DEFAULT_AUTH.getSession()?.user.id ?? null
    )
  : null;
// Collaboration API (invites + membership); shares the auth token with the store.
const DEFAULT_COLLAB = DEFAULT_AUTH
  ? createCollabClient(SUPABASE_CONFIG, fetch, () => DEFAULT_AUTH.getAccessToken())
  : null;

// Test seam: every external client is injectable, defaulting to the real
// module-level instance — runtime behavior is unchanged. The locals shadow the
// old constant names so the component body reads exactly as before.
export interface WayforkDeps {
  localStore?: TripStore;
  auth?: AuthClient | null;
  remoteStore?: TripStore | null;
  collab?: ReturnType<typeof createCollabClient> | null;
  geocode?: NearGeocoder | null; // v1→v2 place refinement; null = backfill only
}

export default function WayforkApp({ deps = {} }: { deps?: WayforkDeps } = {}) {
  const LOCAL_STORE = deps.localStore ?? DEFAULT_LOCAL_STORE;
  const AUTH = deps.auth !== undefined ? deps.auth : DEFAULT_AUTH;
  const REMOTE_STORE = deps.remoteStore !== undefined ? deps.remoteStore : DEFAULT_REMOTE_STORE;
  const COLLAB = deps.collab !== undefined ? deps.collab : DEFAULT_COLLAB;
  const GEOCODE = deps.geocode !== undefined ? deps.geocode : DEFAULT_GEOCODE;
  const [storedTrips, setStoredTrips] = useState<Trip[]>([]);
  const [tripUid, setTripUid] = useState(uidOf(TRIPS[0]));
  const [uploadOpen, setUploadOpen] = useState(false);
  const [welcomed, setWelcomed] = useState(hasBeenWelcomed);
  const [touring, setTouring] = useState(false);
  const endTour = useCallback(() => setTouring(false), []);
  const finishWelcome = () => {
    markWelcomed();
    setWelcomed(true);
  };
  const [tripForm, setTripForm] = useState<"settings" | null>(null);
  const [store, setStore] = useState<TripStore>(LOCAL_STORE);
  const [storeLabel, setStoreLabel] = useState("local browser");
  const [session, setSession] = useState<Session | null>(() => AUTH?.getSession() ?? null);
  // Trips still in this browser that could be imported into the account.
  const [migratable, setMigratable] = useState<Trip[]>([]);
  const [migrating, setMigrating] = useState(false);
  const [migrateError, setMigrateError] = useState<string | null>(null);
  // Outcome of the v1 → v2 write-back pass (null = nothing upgraded to report).
  const [v2Upgrade, setV2Upgrade] = useState<StoreMigrationResult | null>(null);
  // Transient banner about background reconciliation (a co-editor's change was
  // auto-merged, or an unmergeable edit was reloaded to the latest).
  const [syncNote, setSyncNote] = useState<{ message: string; tone: "info" | "warn" } | null>(null);
  // Last server-confirmed snapshot per uid — the common ancestor a re-merge
  // builds on when a save is rejected. Fed by every store read (initial load and
  // background poll) and by successful saves, never the optimistic local edit,
  // so it holds exactly the version the pending edit descended from.
  const lastSyncedRef = useRef<Map<string, Trip>>(new Map());
  const rememberSynced = (trips: Trip[]) => {
    for (const t of trips) lastSyncedRef.current.set(uidOf(t), t);
  };
  // Collaboration: invites addressed to me (inbox) and the share panel for the
  // current trip. reloadKey re-runs the trip load after accepting an invite.
  const [reloadKey, setReloadKey] = useState(0);
  const [myInvites, setMyInvites] = useState<TripInvite[]>([]);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [tripInvites, setTripInvites] = useState<TripInvite[]>([]);
  const [members, setMembers] = useState<TripMember[]>([]);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  // My role on each trip I can access (owner rows are implicit — not stored here).
  const [myMemberships, setMyMemberships] = useState<MyMembership[]>([]);

  // Complete a magic-link sign-in: exchange the tokens in the redirect
  // fragment for a session, then scrub them out of the URL.
  useEffect(() => {
    if (!AUTH) return;
    let cancelled = false;
    void AUTH.consumeUrlTokens(window.location.hash).then((s) => {
      if (!s || cancelled) return;
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      setSession(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load trips from the store that matches the auth state: the per-user remote
  // store when signed in, the browser store otherwise. Re-runs on sign in/out.
  useEffect(() => {
    let cancelled = false;
    const signedIn = !!session && !!REMOTE_STORE;
    const active = signedIn ? REMOTE_STORE! : LOCAL_STORE;
    // Durably upgrade any trips that were read as v1 (they are already v2 in
    // memory — parseTrip migrates on read). Runs in the background after the
    // list renders; a no-op once the store holds only v2 documents.
    const upgradeStored = (s: TripStore, trips: Trip[], myId: string | null) =>
      migrateStoredTrips(s, trips, { myId, geocode: GEOCODE ?? undefined }).then((res) => {
        if (cancelled || (!res.upgraded.length && !res.failed.length)) return;
        markLocalWrite();
        rememberSynced(res.upgraded);
        setStoredTrips((prev) =>
          prev.map((t) => res.upgraded.find((u) => uidOf(u) === uidOf(t)) ?? t)
        );
        setV2Upgrade(res);
      });
    const useLocal = () =>
      LOCAL_STORE.list().then((trips) => {
        if (cancelled) return;
        setStore(LOCAL_STORE);
        setStoreLabel("local browser");
        rememberSynced(trips);
        setStoredTrips(trips);
        setMigratable([]);
        void upgradeStored(LOCAL_STORE, trips, null);
      });
    active
      .list()
      .then(async (trips) => {
        if (cancelled) return;
        setStore(active);
        setStoreLabel(signedIn ? "Supabase (your account)" : "local browser");
        rememberSynced(trips);
        setStoredTrips(trips);
        void upgradeStored(active, trips, signedIn ? session!.user.id : null);
        if (signedIn) {
          // Offer to import any trips still sitting in this browser.
          const accountIds = new Set(trips.map((t) => t.id));
          const pending = (await LOCAL_STORE.list()).filter((t) => !accountIds.has(t.id));
          if (!cancelled) setMigratable(pending);
        } else {
          setMigratable([]);
        }
      })
      .catch(() => {
        if (!cancelled && active !== LOCAL_STORE) void useLocal(); // remote unreachable
      });
    return () => {
      cancelled = true;
    };
  }, [session, reloadKey]);

  // Load pending invitations addressed to the signed-in user (the inbox) and my
  // role on each shared trip (to enforce viewer read-only).
  useEffect(() => {
    if (!COLLAB || !session) {
      setMyInvites([]);
      setMyMemberships([]);
      return;
    }
    let cancelled = false;
    if (session.user.email) {
      COLLAB.listMyInvites(session.user.email)
        .then((invites) => !cancelled && setMyInvites(invites))
        .catch(() => {});
    }
    COLLAB.listMyMemberships(session.user.id)
      .then((m) => !cancelled && setMyMemberships(m))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [session, reloadKey]);

  const importLocalTrips = async () => {
    if (!REMOTE_STORE) return;
    setMigrating(true);
    setMigrateError(null);
    markLocalWrite();
    try {
      const { imported, failed } = await migrateLocalTrips(
        LOCAL_STORE,
        REMOTE_STORE,
        storedTrips.map((t) => t.id)
      );
      const moved = migratable.filter((t) => imported.includes(t.id));
      if (moved.length) {
        setStoredTrips((prev) => [...prev.filter((t) => !imported.includes(t.id)), ...moved]);
      }
      // Keep only trips that failed to import in the banner, and say why.
      setMigratable((prev) => prev.filter((t) => failed.some((f) => f.id === t.id)));
      if (failed.length) {
        setMigrateError(
          `Couldn't import ${failed.length} trip${failed.length > 1 ? "s" : ""} — ${failed[0].error}. They're still saved in this browser.`
        );
      }
    } catch (e) {
      setMigrateError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setMigrating(false);
    }
  };

  // Keep the trip list live: signed in, poll the account store on an interval
  // (and immediately when the tab regains focus) so edits from another device
  // appear; signed out, react to localStorage writes from other tabs. A poll
  // only replaces state when the content actually changed (tripsEqual), and is
  // skipped right after a local write so it can't revert an optimistic update.
  // An informational merge note clears itself; a warning stays until dismissed.
  useEffect(() => {
    if (syncNote?.tone !== "info") return;
    const id = setTimeout(() => setSyncNote(null), 6000);
    return () => clearTimeout(id);
  }, [syncNote]);

  const syncPausedUntil = useRef(0);
  const markLocalWrite = () => {
    syncPausedUntil.current = Date.now() + SYNC_WRITE_GRACE_MS;
  };
  useEffect(() => {
    let cancelled = false;
    const refreshFrom = (s: TripStore, guardEmpty = false) =>
      s
        .list()
        .then((trips) => {
          if (cancelled) return;
          // A background poll that suddenly returns nothing is almost always a
          // transient blip (a lapsed access token answered as anon, RLS yielding
          // an empty set), not a real "every trip was deleted". Replacing state
          // with [] would drop the selected trip and snap the picker back to a
          // built-in — so ignore an empty poll while we still hold trips. The
          // next non-empty poll (or a reload) reconciles.
          if (guardEmpty && trips.length === 0) return;
          rememberSynced(trips); // these are the merge bases for later saves
          setStoredTrips((prev) => (tripsEqual(prev, trips) ? prev : trips));
        })
        .catch(() => {
          /* transient — try again next tick */
        });

    if (session && REMOTE_STORE) {
      const tick = async () => {
        if (document.hidden || Date.now() < syncPausedUntil.current) return;
        // Signed in but the token has lapsed and can't refresh: skip this poll
        // rather than fetch as anon (which RLS answers with an empty list).
        if (AUTH && !(await AUTH.getAccessToken())) return;
        void refreshFrom(REMOTE_STORE, true);
      };
      const id = setInterval(tick, SYNC_INTERVAL_MS);
      const onVisible = () => {
        if (!document.hidden) void tick();
      };
      document.addEventListener("visibilitychange", onVisible);
      return () => {
        cancelled = true;
        clearInterval(id);
        document.removeEventListener("visibilitychange", onVisible);
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === "wayfork.trips") void refreshFrom(LOCAL_STORE);
    };
    window.addEventListener("storage", onStorage);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", onStorage);
    };
  }, [session]);

  const signIn = async (email: string) => {
    if (!AUTH) throw new Error("Sign-in is not configured.");
    await AUTH.sendMagicLink(email, window.location.href.split("#")[0]);
  };
  const signOut = () => {
    AUTH?.signOut().catch(() => {
      /* session already cleared locally */
    });
    setSession(null);
  };

  // Live ECB rates, fetched once at load; the built-in snapshot is the fallback.
  const [rates, setRates] = useState<RateMatrix>(RATES_EUR);
  const [ratesLabel, setRatesLabel] = useState("built-in snapshot");
  useEffect(() => {
    let cancelled = false;
    fetchRatesEUR(Object.keys(RATES_EUR))
      .then(({ rates: live, date }) => {
        if (!cancelled) {
          setRates(live);
          setRatesLabel(`ECB ${date}`);
        }
      })
      .catch(() => {
        /* offline or blocked — stay on the built-in snapshot */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const allTrips = mergeWithBuiltins(TRIPS, storedTrips);
  const trip = allTrips.find((t) => uidOf(t) === tripUid) ?? TRIPS[0];
  const isStored = storedTrips.some((t) => t.id === trip.id);
  const isBuiltin = TRIPS.some((b) => b.id === trip.id);
  const isOverride = isStored && isBuiltin; // edited copy of a shipped trip

  // Collaboration derived state. A trip is "shared with me" when its row is
  // owned by someone else; I can share a trip that lives in my account and
  // isn't itself shared in. tripOwnerId is the row owner to address invites to.
  const myId = session?.user.id ?? null;
  const isSharedWithMe = !!(myId && trip.owner && trip.owner !== myId);
  const canShare = !!(session && isStored && !isSharedWithMe);
  const tripOwnerId = trip.owner ?? myId;

  // My role on the current trip: owner for my own/local trips, else my
  // membership role (default viewer). Viewers get a read-only view.
  const membershipRole = myMemberships.find(
    (m) => m.trip_owner === trip.owner && m.trip_id === trip.id
  )?.role;
  const myRole = !session || !trip.owner || trip.owner === myId ? "owner" : membershipRole ?? "viewer";
  const canEdit = myRole !== "viewer";

  // Close the share panel when switching trips.
  useEffect(() => {
    setShareOpen(false);
    setShareError(null);
  }, [tripUid]);

  const refreshShare = () => {
    if (!COLLAB || !tripOwnerId) return;
    COLLAB.listTripInvites(tripOwnerId, trip.id)
      .then(setTripInvites)
      .catch(() => setTripInvites([]));
    COLLAB.listMembers(tripOwnerId, trip.id)
      .then(setMembers)
      .catch(() => setMembers([]));
  };

  const openShare = () => {
    setShareError(null);
    setTripInvites([]);
    setMembers([]);
    setShareOpen(true);
    refreshShare();
  };

  const inviteToTrip = async (email: string, role: TripRole) => {
    if (!COLLAB || !session?.user.email || !tripOwnerId) return;
    setShareBusy(true);
    setShareError(null);
    try {
      await COLLAB.createInvite({
        tripOwner: tripOwnerId,
        tripId: trip.id,
        tripName: trip.name,
        email,
        role,
        invitedBy: session.user.id,
        invitedByEmail: session.user.email,
      });
      refreshShare();
    } catch (e) {
      setShareError(e instanceof Error ? e.message : "Could not send the invite.");
    } finally {
      setShareBusy(false);
    }
  };

  const revokeInvite = (id: string) => {
    if (!COLLAB) return;
    COLLAB.revokeInvite(id)
      .then(refreshShare)
      .catch((e) => setShareError(e instanceof Error ? e.message : "Could not revoke the invite."));
  };

  const removeMember = (userId: string) => {
    if (!COLLAB || !tripOwnerId) return;
    COLLAB.removeMember(tripOwnerId, trip.id, userId)
      .then(refreshShare)
      .catch((e) => setShareError(e instanceof Error ? e.message : "Could not remove the member."));
  };

  const leaveTrip = () => {
    if (!COLLAB || !trip.owner || !myId) return;
    COLLAB.leaveTrip(trip.owner, trip.id, myId)
      .then(() => {
        setTripUid(uidOf(TRIPS[0]));
        setReloadKey((k) => k + 1);
      })
      .catch((e) => console.error("leave trip failed:", e));
  };

  const acceptInvite = async (id: string) => {
    if (!COLLAB) return;
    setAcceptingId(id);
    setInboxError(null);
    try {
      await COLLAB.acceptInvite(id);
      setMyInvites((prev) => prev.filter((i) => i.id !== id));
      setReloadKey((k) => k + 1); // pull in the newly-shared trip
    } catch (e) {
      setInboxError(e instanceof Error ? e.message : "Could not accept the invite.");
    } finally {
      setAcceptingId(null);
    }
  };

  // Persist an edit with the optimistic-concurrency guard. On a rejected save
  // (a co-editor saved first) re-merge the local intent onto the latest remote
  // over their common ancestor and retry against the fresh version. Bails to the
  // caller's reload path if the merge can't be validated or the trip is gone.
  const persist = async (next: Trip): Promise<{ saved: Trip; merged: boolean }> => {
    let attempt = next;
    let merged = false;
    for (let i = 0; i < 3; i++) {
      try {
        return { saved: await store.save(attempt), merged };
      } catch (e) {
        if (!(e instanceof TripConflictError) || !e.remote) throw e;
        const base = lastSyncedRef.current.get(uidOf(next)) ?? e.remote;
        const result = mergeTrip(base, next, e.remote);
        if (validateTrip(result.merged).length) throw e;
        attempt = { ...result.merged, version: e.remote.version };
        merged = true;
      }
    }
    throw new TripConflictError(null); // retries exhausted (rapid third-party writes)
  };

  const saveTrip = (next: Trip) => {
    markLocalWrite();
    setStoredTrips((prev) => [...prev.filter((t) => t.id !== next.id), next]); // optimistic
    void persist(next)
      .then(({ saved, merged }) => {
        markLocalWrite(); // the merge round-trip may have outlasted the first grace
        lastSyncedRef.current.set(uidOf(saved), saved);
        setStoredTrips((prev) => [...prev.filter((t) => t.id !== saved.id), saved]);
        if (merged) setSyncNote({ message: "Merged an update from another editor.", tone: "info" });
      })
      .catch(async (e) => {
        if (!(e instanceof TripConflictError)) {
          console.error("trip save failed:", e);
          return;
        }
        // Unmergeable (invalid merge or deleted remotely): reload the latest so
        // the user is editing real state, and say what happened.
        try {
          const trips = await store.list();
          rememberSynced(trips);
          setStoredTrips(trips);
        } catch {
          /* transient — the poll will reconcile */
        }
        setSyncNote({
          message: "This trip changed elsewhere and couldn't be auto-merged — reloaded to the latest.",
          tone: "warn",
        });
      });
  };

  const addTrip = (t: Trip): AddTripResult => {
    if (TRIPS.some((b) => b.id === t.id)) {
      return { error: `A built-in trip already uses the id "${t.id}" — give the trip a different id.` };
    }
    // A pasted trip whose id matches an existing (non-built-in) trip is an AI
    // enrichment of that scaffold: overwrite the same row in place (reuse its
    // uid/owner/version) instead of creating a duplicate, and soft-compare the
    // days/dates/locations that were meant to be copied verbatim.
    const scaffold = storedTrips.find((x) => x.id === t.id);
    let warnings: string[] | undefined;
    let trip: Trip;
    if (scaffold) {
      warnings = scaffoldMismatches(scaffold, t);
      trip = { ...t, uid: scaffold.uid ?? newUid(), owner: scaffold.owner, version: scaffold.version };
    } else {
      // Stamp a stable uid now (uploaded JSON usually has none) so the trip keeps
      // one identity across reads and can later be shared.
      trip = t.uid ? t : { ...t, uid: newUid() };
    }
    saveTrip(trip);
    setTripUid(uidOf(trip));
    if (!warnings?.length) setUploadOpen(false);
    return { warnings };
  };

  // A freshly planned scaffold: persist it and open it (its id is newly minted,
  // so there is no collision or replacement to worry about).
  // New trip (wizard): the scaffold is saved and opened at once — on Explore,
  // so the next step is adding places.
  const [wizardOpen, setWizardOpen] = useState(false);
  const [landOnExplore, setLandOnExplore] = useState<string | null>(null);
  const createScaffold = (t: Trip) => {
    saveTrip(t);
    setTripUid(uidOf(t));
    setLandOnExplore(uidOf(t));
  };

  const removeCurrentTrip = () => {
    markLocalWrite();
    store.remove(trip.id).catch((e) => console.error("trip remove failed:", e));
    setStoredTrips((prev) => prev.filter((t) => t.id !== trip.id));
    if (!isBuiltin) setTripUid(uidOf(TRIPS[0])); // resetting an override keeps it selected
  };

  const saveTripForm = (t: Trip): string[] => {
    const errors = validateTrip(t);
    if (errors.length) return errors;
    saveTrip(t);
    setTripUid(uidOf(t));
    setTripForm(null);
    return [];
  };

  const [adminOpen, setAdminOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const isAdmin =
    !!session && (session.user.email ?? "").toLowerCase() === ADMIN_EMAIL.toLowerCase();

  return (
    <SideSheet>
      <div>
        {migratable.length > 0 && (
          <MigrationBanner
            trips={migratable}
            busy={migrating}
            error={migrateError}
            onImport={importLocalTrips}
            onDismiss={() => {
              setMigratable([]);
              setMigrateError(null);
            }}
          />
        )}
        {v2Upgrade && (
          <V2MigrationBanner
            upgraded={v2Upgrade.upgraded.length}
            estimatedPlaces={v2Upgrade.estimatedPlaces}
            failed={v2Upgrade.failed}
            onReview={(() => {
              const first = v2Upgrade.upgraded.find((t) => t.days.some((d) => d.slots.some((x) => x.place.estimated)));
              return first ? () => setTripUid(uidOf(first)) : null;
            })()}
            onDownloadBackup={Object.keys(listV1Backups()).length ? downloadV1Backups : null}
            onDismiss={() => setV2Upgrade(null)}
          />
        )}
        {myInvites.length > 0 && (
          <InvitesInbox invites={myInvites} busyId={acceptingId} error={inboxError} onAccept={acceptInvite} />
        )}
        {syncNote && (
          <SyncNotice
            message={syncNote.message}
            tone={syncNote.tone}
            onDismiss={() => setSyncNote(null)}
          />
        )}
        {!welcomed && storedTrips.length === 0 && (
          <Welcome
            onPlan={() => {
              finishWelcome();
              setWizardOpen(true);
            }}
            onExplore={() => {
              finishWelcome();
              setTripUid(uidOf(TRIPS[0]));
              setTouring(true);
            }}
            onImport={() => {
              finishWelcome();
              setUploadOpen(true);
              setTimeout(() => document.getElementById("upload-trip")?.scrollIntoView({ behavior: "smooth" }), 60);
            }}
            onDismiss={finishWelcome}
          />
        )}
        {touring && <Tour onClose={endTour} />}
        {wizardOpen && (
          <NewTripWizard
            onCreate={createScaffold}
            onAiTrip={addTrip}
            onDone={() => setWizardOpen(false)}
            onCancel={() => setWizardOpen(false)}
          />
        )}
        <TripView
          key={uidOf(trip)}
          trip={trip}
          rates={rates}
          ratesLabel={ratesLabel}
          storeLabel={storeLabel}
          canEdit={canEdit}
          onTripChange={saveTrip}
          initialTab={landOnExplore === uidOf(trip) ? "explore" : undefined}
          suggestInvite={!!(canShare && trip.participants.length > 1 && !members.length && !tripInvites.length)}
          switcher={
            allTrips.length > 1 ? (
              <select
                value={uidOf(trip)}
                onChange={(e) => setTripUid(e.target.value)}
                aria-label="Switch trip"
                className="rounded-md px-1.5 py-0.5 text-xs font-semibold max-w-full"
                style={{ border: `1px solid ${C.border}`, background: C.card, color: C.line }}
              >
                {allTrips.map((t) => {
                  const stored = storedTrips.some((s) => s.id === t.id);
                  const builtin = TRIPS.some((b) => b.id === t.id);
                  return (
                    <option key={uidOf(t)} value={uidOf(t)}>
                      {t.name}
                      {builtin ? (stored ? " (edited example)" : " (example)") : ""}
                    </option>
                  );
                })}
              </select>
            ) : undefined
          }
          onShare={canShare ? () => (shareOpen ? setShareOpen(false) : openShare()) : undefined}
          shareActive={shareOpen}
          note={
            AUTH && !session ? (
              <>
                Saved in this browser ·{" "}
                <button onClick={() => setAccountOpen(true)} className="underline" style={{ color: C.line }}>
                  Sign in to sync
                </button>
              </>
            ) : undefined
          }
          menu={[
            { label: "New trip", hint: "Where, when, who — optionally drafted by an AI", onSelect: () => setWizardOpen(true) },
            { label: "Import a trip file", hint: "Paste or upload a Wayfork trip (JSON)", onSelect: () => setUploadOpen(true) },
            ...(canEdit ? [{ label: "Trip settings", hint: "Name, currencies, travellers", onSelect: () => setTripForm("settings") }] : []),
            // (Export PDF is added here by the trip view.)
            "divider" as const,
            { label: "Show me around", onSelect: () => setTouring(true) },
            ...(AUTH
              ? [
                  session
                    ? { label: "Account", hint: session.user.email ?? undefined, onSelect: () => setAccountOpen(true) }
                    : { label: "Sign in to sync", hint: "Keep trips on every device; needed to share", onSelect: () => setAccountOpen(true) },
                ]
              : []),
            ...(isAdmin ? [{ label: "Admin", onSelect: () => setAdminOpen((o) => !o) }] : []),
            ...(isStored && !isSharedWithMe
              ? [
                  "divider" as const,
                  {
                    label: isOverride ? "Reset to the example" : "Remove this trip",
                    tone: "danger" as const,
                    onSelect: removeCurrentTrip,
                  },
                ]
              : []),
            ...(isSharedWithMe ? ["divider" as const, { label: "Leave this trip", tone: "danger" as const, onSelect: leaveTrip }] : []),
          ]}
          belowHeader={
            <>
              {AUTH && accountOpen && (
                <div className="relative">
                  <AuthBar
                    session={session}
                    onSignIn={signIn}
                    onSignOut={signOut}
                    isAdmin={isAdmin}
                    onAdmin={() => setAdminOpen((o) => !o)}
                  />
                  <button
                    onClick={() => setAccountOpen(false)}
                    aria-label="Close account"
                    className="absolute top-2 right-2 px-1 text-sm"
                    style={{ color: C.sub }}
                  >
                    ✕
                  </button>
                </div>
              )}
              {isAdmin && adminOpen && session && <AdminPanel session={session} onClose={() => setAdminOpen(false)} />}
              {shareOpen && canShare && (
                <SharePanel
                  tripName={trip.name}
                  invites={tripInvites}
                  members={members}
                  busy={shareBusy}
                  error={shareError}
                  onInvite={inviteToTrip}
                  onRevoke={revokeInvite}
                  onRemoveMember={removeMember}
                  onClose={() => setShareOpen(false)}
                />
              )}
              {uploadOpen && (
                <div className="relative">
                  <button
                    onClick={() => setUploadOpen(false)}
                    aria-label="Close import"
                    className="absolute top-2 right-2 px-1 text-sm z-10"
                    style={{ color: C.sub }}
                  >
                    ✕
                  </button>
                  <UploadTrip onLoaded={addTrip} />
                </div>
              )}
              {tripForm !== null && (
                <TripForm
                  key={`${tripForm}-${uidOf(trip)}`}
                  initial={trip}
                  onSave={saveTripForm}
                  onCancel={() => setTripForm(null)}
                />
              )}
            </>
          }
        />
      </div>
    </SideSheet>
  );
}

// Exported for component tests only — the app always renders it via WayforkApp.
export function TripView({
  trip,
  rates,
  ratesLabel,
  storeLabel,
  canEdit,
  onTripChange,
  menu = [],
  switcher,
  onShare,
  shareActive,
  note,
  belowHeader,
  initialTab,
  suggestInvite = false,
}: {
  trip: Trip;
  rates: RateMatrix;
  ratesLabel: string;
  storeLabel: string;
  canEdit: boolean;
  onTripChange: (next: Trip) => void;
  // From the app shell: trip-level menu items, the trip picker, Share, a
  // quiet note under the title, and panels opened from the menu.
  menu?: (MenuItem | "divider")[];
  switcher?: ReactNode;
  onShare?: () => void;
  shareActive?: boolean;
  note?: ReactNode;
  belowHeader?: ReactNode;
  initialTab?: PlannerTab; // a freshly created trip opens on Explore
  suggestInvite?: boolean; // travelling with others and nobody invited yet
}) {
  // On the trip's own dates it opens on Go, at today's day.
  const todayIdx = useMemo(() => {
    const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local
    return trip.days.findIndex((d) => d.date === today);
  }, [trip.days]);
  const [tab, setTab] = useState<PlannerTab>(initialTab ?? (todayIdx >= 0 ? "go" : "plan"));
  const sheet = useSheet();
  const [dayIdx, setDayIdx] = useState(todayIdx >= 0 && !initialTab ? todayIdx : 0);
  const day = trip.days[dayIdx] ?? trip.days[0];

  const [dayStarts, setDayStarts] = useState<Record<string, number>>(() =>
    Object.fromEntries(trip.days.map((d) => [d.id, d.startTimeMin]))
  );
  const [activeVariants, setActiveVariants] = useState<Record<string, string>>(() =>
    Object.fromEntries(trip.days.flatMap((d) => d.slots).map((s) => [s.id, s.defaultVariantId]))
  );
  const [ccyView, setCcyView] = useState<CurrencyView>("local");

  // Per-day forecast, fetched once per day (null = no forecast available).
  const [weather, setWeather] = useState<Record<string, DayWeather | null>>({});
  useEffect(() => {
    const loc = day.location;
    if (!loc || weather[day.id] !== undefined) return;
    let cancelled = false;
    fetchDayWeather(loc, day.date).then((w) => {
      if (!cancelled) setWeather((prev) => ({ ...prev, [day.id]: w }));
    });
    return () => {
      cancelled = true;
    };
  }, [day.id, day.date, day.location, weather]);
  const dayWeather = day.location ? weather[day.id] : undefined;

  const viewCcy = trip.currencies[ccyView];
  const dayStart = dayStarts[day.id] ?? day.startTimeMin;

  const schedule = useMemo(
    () => computeSchedule({ ...day, startTimeMin: dayStart }, activeVariants),
    [day, dayStart, activeVariants]
  );
  // Same numbering as the map's numbered stops (slotMarkerNumbers is
  // shared with the trip map) — lets the timeline show which stop a slot is.
  const markerNumbers = useMemo(() => slotMarkerNumbers(day), [day]);

  // Projection covers the active variants of ALL days, not just the visible one.
  const variantCostEUR = useMemo(
    () =>
      trip.days.reduce(
        (total, d) =>
          total +
          computeSchedule({ ...d, startTimeMin: dayStarts[d.id] ?? d.startTimeMin }, activeVariants).reduce(
            (s, r) => s + convert(r.variant.cost.amount, r.variant.cost.currency, "EUR", rates),
            0
          ),
        0
      ),
    [trip.days, dayStarts, activeVariants, rates]
  );

  const expensesEUR = useMemo(
    () => trip.expenses.reduce((s, e) => s + convert(e.amount, e.currency, "EUR", rates), 0),
    [trip.expenses, rates]
  );

  // "Export PDF": snapshot the map, render the print view, open the print
  // dialog (Save as PDF); the view goes away once printing is done.
  const [printing, setPrinting] = useState<{ mapImage: string | null } | null>(null);
  const exportPdf = async () => setPrinting({ mapImage: await snapshotMap() });
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done);
    const t = setTimeout(() => window.print(), 300); // let the map image decode
    return () => {
      clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [printing]);
  const balances = useMemo(() => computeBalances(trip, rates), [trip, rates]);

  // Readiness: what's left before the trip, and the checklist that lists it.
  const readiness = useMemo(
    () => tripReadiness(trip, activeVariants, dayStarts, { weather, suggestInvite }),
    [trip, activeVariants, dayStarts, weather, suggestInvite]
  );
  const [checklistOpen, setChecklistOpen] = useState(false);
  const goToItem = (item: ReadinessItem) => {
    if (item.kind === "invite") return onShare?.();
    if (item.dayIdx !== null) setDayIdx(item.dayIdx);
    setTab(item.kind === "empty-day" ? "explore" : "plan"); // an empty day is filled from Explore
    if (item.slotId) {
      setMapFocus((f) => ({ slotId: item.slotId!, nonce: (f?.nonce ?? 0) + 1 }));
      setTimeout(() => document.getElementById(`slot-${item.slotId}`)?.scrollIntoView?.({ behavior: "smooth", block: "center" }), 80);
    }
  };
  // Back on plan (Go): make a push permanent — the day departs later — and
  // keep where the traveller is as an unplanned stop.
  const shiftDay = (minutes: number) => {
    const start = dayStart + minutes;
    setDayStarts((st) => ({ ...st, [day.id]: start }));
    setEditError(applyTrip(upsertDay(trip, { ...day, startTimeMin: start })));
  };
  const keepPlace = async (at: { lat: number; lon: number }, afterSlotId: string | null) => {
    const found = await reversePlace(at);
    const title = found?.title ?? "Unplanned stop";
    const slot = starterSlot(trip.currencies.local, { name: found?.place.name ?? title, lat: at.lat, lon: at.lon }, title);
    slot.variants[0].microSteps = [{ id: newId("ms"), type: "wait", label: "Unplanned stop", durationMin: 30, distanceKm: null }];
    setEditError(applyTrip(insertSlotAfter(trip, day.id, afterSlotId ?? day.slots[day.slots.length - 1]?.id ?? null, slot)));
  };

  // "How do you get here?": add the walk or drive from the stop before to
  // the chosen option (estimated), so the day says how you move.
  const [wayBusy, setWayBusy] = useState<string | null>(null);
  const addWayThere = async (slotId: string) => {
    const idx = day.slots.findIndex((sl) => sl.id === slotId);
    const prev = day.slots[idx - 1];
    const slot = day.slots[idx];
    const active = slot?.variants.find((v) => v.id === (activeVariants[slotId] ?? slot.defaultVariantId)) ?? slot?.variants[0];
    if (!prev || !slot || !active) return;
    setWayBusy(slotId);
    try {
      const leg = await estimateLeg(prev.place, slot.place);
      const moveStep = {
        id: newId("ms"),
        type: leg.type,
        label: `${leg.type === "walk" ? "Walk" : "Drive"} from ${prev.title}`,
        durationMin: leg.durationMin,
        distanceKm: leg.distanceKm,
      };
      setEditError(applyTrip(upsertVariant(trip, slotId, { ...active, estimated: true, microSteps: [moveStep, ...active.microSteps] })));
    } finally {
      setWayBusy(null);
    }
  };
  const txns = useMemo(() => settle(balances), [balances]);
  const pName = (id: string) => trip.participants.find((p) => p.id === id)?.name || id;

  // Expense CRUD: null = closed, "new" = add form, otherwise the expense being edited.
  const [expenseForm, setExpenseForm] = useState<"new" | ExpenseItem | null>(null);

  // Itinerary CRUD state.
  // Editing happens in place (no Edit mode). Where a new stop goes: after
  // this slot (its "+ Add stop here" line); null = no form open.
  const [newStopAfter, setNewStopAfter] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  // Go (the travel day): the position the traveller shares, if any.
  const [me, setMe] = useState<Me | null>(null);
  const [slotForm, setSlotForm] = useState<ItinerarySlot | null>(null); // the stop being edited
  const [variantForm, setVariantForm] = useState<{ slotId: string; variant: VariantNode | null } | null>(null);
  const [editError, setEditError] = useState<string[]>([]);

  // The trip map behind the planner sheet: focus requests fly it to a slot's
  // stop or a variant's track; clicking a stop brings its slot into view here.
  const [mapFocus, setMapFocus] = useState<MapFocus | null>(null);
  const focusOnMap = (slotId: string, variantId?: string) => {
    setMapFocus((f) => ({ slotId, variantId, nonce: (f?.nonce ?? 0) + 1 }));
    sheet.showMap(); // phones: the map comes forward
  };
  const focusVariant = (slotId: string, variantId: string) => focusOnMap(slotId, variantId);
  const selectSlotFromMap = (slotId: string, idx: number) => {
    setDayIdx(idx);
    setTab("plan");
    setMapFocus((f) => ({ slotId, nonce: (f?.nonce ?? 0) + 1 }));
    setTimeout(() => document.getElementById(`slot-${slotId}`)?.scrollIntoView?.({ behavior: "smooth", block: "center" }), 60);
  };

  // Reachability rings from one slot's place (◎): walking is computed locally;
  // transit asks Transitous one-to-all and falls back to walking if it fails.
  const [reachReq, setReachReq] = useState<{ slotId: string; mode: ReachMode } | null>(null);
  const [reachBandsState, setReachBands] = useState<{ bands: ReachBand[] | null; note: string | null }>({
    bands: null,
    note: null,
  });
  const reachSlot = reachReq
    ? trip.days.flatMap((d) => d.slots).find((sl) => sl.id === reachReq.slotId) ?? null
    : null;
  // Rings depart when the plan leaves the slot's place: its scheduled end.
  const reachDay = reachSlot ? trip.days.find((d) => d.slots.includes(reachSlot)) ?? null : null;
  const reachLeaveMin = reachDay
    ? computeSchedule({ ...reachDay, startTimeMin: dayStarts[reachDay.id] ?? reachDay.startTimeMin }, activeVariants).find(
        (r) => r.slot.id === reachSlot!.id
      )?.end ?? null
    : null;
  useEffect(() => {
    if (!reachReq || !reachSlot || !reachDay || reachLeaveMin === null) return;
    let cancelled = false;
    const origin = reachSlot.place;
    setReachBands({ bands: null, note: null });
    if (reachReq.mode === "walk") {
      setReachBands({ bands: reachBands(origin, []), note: null });
      return;
    }
    void (async () => {
      const tz = await fetchTimeZone(origin);
      const dep = slotDeparture(origin, reachDay.date, reachLeaveMin, tz, new Date());
      const stops = await fetchReachableStops(origin, Math.max(...REACH_BANDS), dep.time);
      if (cancelled) return;
      setReachBands(
        stops
          ? { bands: reachBands(origin, stops), note: `departing ${dep.label} · Transitous` }
          : { bands: reachBands(origin, []), note: "transit unavailable — showing walking only" }
      );
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reachReq?.slotId, reachReq?.mode, reachSlot?.place.lat, reachSlot?.place.lon, reachDay?.date, reachLeaveMin]);
  const reachOverlay: ReachOverlay | null =
    reachReq && reachSlot
      ? {
          originName: reachSlot.place.name,
          mode: reachReq.mode,
          bands: reachBandsState.bands,
          note: reachBandsState.note,
          onMode: (mode) => setReachReq((r) => (r ? { ...r, mode } : r)),
          onClose: () => setReachReq(null),
        }
      : null;
  const activateVariant = (slotId: string, variantId: string) =>
    setActiveVariants((s) => ({ ...s, [slotId]: variantId }));

  // Validate, then persist through the repository; returns the problems.
  const applyTrip = (next: Trip): string[] => {
    const errors = validateTrip(next);
    if (!errors.length) {
      onTripChange(next);
      setEditError([]);
    }
    return errors;
  };

  const saveExpense = (exp: ExpenseItem): string[] => {
    const errors = applyTrip(upsertExpense(trip, exp));
    if (!errors.length) setExpenseForm(null);
    return errors;
  };

  const saveSlot = (slot: ItinerarySlot): string[] => {
    const errors = applyTrip(upsertSlot(trip, day.id, slot));
    if (!errors.length) setSlotForm(null);
    return errors;
  };
  const saveNewStop = (slot: ItinerarySlot): string[] => {
    const errors = applyTrip(insertSlotAfter(trip, day.id, newStopAfter, slot));
    if (!errors.length) setNewStopAfter(null);
    return errors;
  };
  const openNewStop = (afterSlotId: string) => {
    setNewStopAfter(afterSlotId);
    setSlotForm(null);
    setVariantForm(null);
  };

  // Discover state shared between panel and map: the anchor slot new places
  // chain after (null = last placed slot), and the last executed search so
  // the map can draw its center/radius/pins. Both reset when the day changes.
  const [discoverAnchorId, setDiscoverAnchorId] = useState<string | null>(null);
  const [discoverQuery, setDiscoverQuery] = useState<DiscoverQuery | null>(null);
  useEffect(() => {
    setDiscoverAnchorId(null);
    setDiscoverQuery(null);
  }, [day.id]);

  // One-click add from the Discover panel: a slot at the POI's place,
  // inserted right after the anchor, connected by a real (estimated) leg —
  // OSRM-routed walk ≤2.5km, drive beyond, haversine fallback. The anchor
  // then advances to the new slot so subsequent adds chain onwards.
  // A place from Discover, the map search or a tapped pin becomes a stop
  // after the anchor (the "Start from" slot, else the day's last placed one).
  const addPoiSlot = async (poi: {
    name: string;
    lat: number;
    lon: number;
    title?: string;
    openingHours?: string;
  }): Promise<string[]> => {
    const anchor = anchorSlot(day, discoverAnchorId);
    const slot = starterSlot(
      trip.currencies.local,
      { name: poi.name, lat: poi.lat, lon: poi.lon },
      poi.title ?? poi.name
    );
    if (poi.openingHours) slot.openingHours = poi.openingHours; // the readiness check uses it
    if (anchor?.place) {
      const leg = await estimateLeg(anchor.place, slot.place);
      slot.variants[0].microSteps = [
        {
          id: newId("ms"),
          type: leg.type,
          label: `${leg.type === "walk" ? "Walk" : "Drive"} from ${anchor.place.name}`,
          durationMin: leg.durationMin,
          distanceKm: leg.distanceKm,
        },
      ];
      slot.variants[0].estimated = true;
    }
    const errors = applyTrip(insertSlotAfter(trip, day.id, anchor?.id ?? null, slot));
    if (!errors.length) setDiscoverAnchorId(slot.id);
    return errors;
  };

  const saveVariant = (slotId: string) => (variant: VariantNode): string[] => {
    const errors = applyTrip(upsertVariant(trip, slotId, variant));
    if (!errors.length) setVariantForm(null);
    return errors;
  };

  // A pin dragged on the map (or "✓ confirm" on an estimated place): the
  // position becomes the user's own. Undoable for a few seconds.
  const [movedStop, setMovedStop] = useState<{ slotId: string; title: string; before: Place; errors: string[] } | null>(null);
  const moveStop = (slotId: string, at: { lat: number; lon: number }) => {
    const slot = trip.days.flatMap((d) => d.slots).find((sl) => sl.id === slotId);
    if (!slot) return;
    const moved = slot.place.lat !== at.lat || slot.place.lon !== at.lon;
    const errors = applyTrip(setSlotPlace(trip, slotId, at));
    setMovedStop(moved || errors.length ? { slotId, title: slot.title, before: slot.place, errors } : null);
  };
  useEffect(() => {
    if (!movedStop) return;
    const id = setTimeout(() => setMovedStop(null), 8000);
    return () => clearTimeout(id);
  }, [movedStop]);

  // One-click "add a real transit option" beside "+ variant": routes from the
  // nearest earlier placed slot to this one via Transitous, and saves the
  // best itinerary as a new variant (with its own route geometry for the map).
  const [transitBusyId, setTransitBusyId] = useState<string | null>(null);
  const [transitError, setTransitError] = useState<{ slotId: string; message: string } | null>(null);

  const addTransitOption = async (slot: ItinerarySlot) => {
    const origin = previousPlace(day, slot.id);
    if (!origin || !slot.place) return;
    setTransitBusyId(slot.id);
    setTransitError(null);
    try {
      // Depart from the previous place when the plan starts this slot.
      const startMin = schedule.find((r) => r.slot.id === slot.id)?.start ?? dayStart;
      const dep = slotDeparture(origin, day.date, startMin, await fetchTimeZone(origin), new Date());
      const plans = await fetchTransitPlans(origin, slot.place, fetch, { time: dep.time });
      if (!plans.length) {
        setTransitError({
          slotId: slot.id,
          message: "No transit options found — the routing service may be unavailable.",
        });
        return;
      }
      if (plans.length === 1) pickTransit(slot.id, plans[0], "Public transit");
      else setTransitChoice({ slotId: slot.id, plans, departs: dep.label, added: [] });
    } finally {
      setTransitBusyId(null);
    }
  };
  // Several itineraries: the user picks which to add (each becomes an option).
  const [transitChoice, setTransitChoice] = useState<{ slotId: string; plans: TransitItinerary[]; departs: string; added: number[] } | null>(null);
  const pickTransit = (slotId: string, it: TransitItinerary, name = `Transit: ${rideSummary(it)}`) => {
    const errors = saveVariant(slotId)(transitItineraryToVariant(it, trip.currencies.local, name));
    if (errors.length) setTransitError({ slotId, message: errors.join("; ") });
    return errors;
  };

  // "Use in my plan" from a tapped live vehicle: the ride becomes a new slot
  // (after the chosen one, walking from its place to the boarding stop) or an
  // alternative variant of a slot (walking from the previous slot and on to
  // this slot's place). Estimated, like every looked-up itinerary.
  const addLiveTrip = ({ details, fromIdx, toIdx, target }: UseTripRequest): string[] => {
    const local = trip.currencies.local;
    if (target.kind === "slot") {
      const anchor = target.afterSlotId ? day.slots.find((sl) => sl.id === target.afterSlotId) : undefined;
      const alight = details.stops[toIdx];
      const slot = starterSlot(local, { name: alight.name, lat: alight.lat, lon: alight.lon }, tripSlotTitle(details, fromIdx, toIdx));
      const variant = tripToVariant(details, fromIdx, toIdx, { currency: local, walkFrom: anchor?.place ?? null });
      slot.variants = [variant];
      slot.defaultVariantId = variant.id;
      const errors = applyTrip(insertSlotAfter(trip, day.id, target.afterSlotId, slot));
      if (!errors.length) focusOnMap(slot.id, variant.id);
      return errors;
    }
    const slot = day.slots.find((sl) => sl.id === target.slotId);
    if (!slot) return ["That stop no longer exists."];
    const variant = tripToVariant(details, fromIdx, toIdx, {
      currency: local,
      walkFrom: previousPlace(day, slot.id),
      walkTo: slot.place,
    });
    const errors = applyTrip(upsertVariant(trip, slot.id, variant));
    if (!errors.length) {
      activateVariant(slot.id, variant.id);
      focusOnMap(slot.id, variant.id);
    }
    return errors;
  };

  const [dayForm, setDayForm] = useState<"new" | Day | null>(null);

  const saveDay = (d: Day): string[] => {
    const errors = applyTrip(upsertDay(trip, d));
    if (!errors.length) {
      setDayForm(null);
      setDayStarts((s) => ({ ...s, [d.id]: d.startTimeMin }));
    }
    return errors;
  };

  const removeCurrentDay = () => {
    const errors = applyTrip(removeDay(trip, day.id));
    setEditError(errors);
    if (!errors.length) setDayIdx(0);
  };

  // A stop's ⋯ menu: looking around for everyone, editing for editors.
  const stopMenu = (row: (typeof schedule)[number], rowIdx: number): (MenuItem | "divider")[] => {
    const slot = row.slot;
    const from = previousPlace(day, slot.id);
    const types = row.variant.microSteps.map((m) => m.type);
    const mode = types.some((t) => t === "metro" || t === "bus" || t === "train")
      ? "transit"
      : types.some((t) => t === "car" || t === "shuttle")
        ? "driving"
        : "walking";
    const look: MenuItem[] = [
      {
        label: reachReq?.slotId === slot.id ? "Hide what's reachable" : "Show what's reachable",
        hint: "Rings for 15 / 30 / 45 minutes from here",
        onSelect: () => setReachReq((r) => (r?.slotId === slot.id ? null : { slotId: slot.id, mode: r?.mode ?? "walk" })),
      },
      ...(from
        ? [
            {
              label: "Directions in Maps",
              hint: `From ${from.name}`,
              onSelect: () => void window.open(mapsLink(from, slot.place, mode), "_blank", "noopener"),
            },
          ]
        : []),
    ];
    if (!canEdit) return look;
    const edit = () => {
      setNewStopAfter(null);
    };
    return [
      {
        label: "Edit stop",
        hint: "Title, place, checkpoint",
        onSelect: () => {
          edit();
          setVariantForm(null);
          setSlotForm(slot);
        },
      },
      {
        label: "Add an option",
        hint: "Another way to do this stop",
        onSelect: () => {
          edit();
          setSlotForm(null);
          setVariantForm({ slotId: slot.id, variant: null });
        },
      },
      ...(from
        ? [
            {
              label: transitBusyId === slot.id ? "Finding routes…" : "Find transit routes",
              hint: `From ${from.name}, at the planned time`,
              disabled: transitBusyId === slot.id,
              onSelect: () => void addTransitOption(slot),
            },
          ]
        : []),
      ...slot.variants.map((v) => ({
        label: `Edit option: ${v.name}`,
        onSelect: () => {
          edit();
          setSlotForm(null);
          setVariantForm({ slotId: slot.id, variant: v });
        },
      })),
      "divider" as const,
      ...look,
      "divider" as const,
      ...(rowIdx > 0 ? [{ label: "Move up", onSelect: () => setEditError(applyTrip(moveSlot(trip, slot.id, -1))) }] : []),
      ...(rowIdx < day.slots.length - 1
        ? [{ label: "Move down", onSelect: () => setEditError(applyTrip(moveSlot(trip, slot.id, 1))) }]
        : []),
      ...(slot.variants.length > 1
        ? slot.variants.map((v) => ({
            label: `Delete option: ${v.name}`,
            tone: "danger" as const,
            onSelect: () => setEditError(applyTrip(removeVariant(trip, slot.id, v.id))),
          }))
        : []),
      ...(day.slots.length > 1
        ? [{ label: "Delete stop", tone: "danger" as const, onSelect: () => setEditError(applyTrip(removeSlot(trip, slot.id))) }]
        : []),
    ];
  };

  const projectedEUR = expensesEUR + variantCostEUR;

  const dateRange =
    trip.days.length > 1
      ? `${trip.days[0].date} → ${trip.days[trip.days.length - 1].date}`
      : trip.days[0].date;

  return (
    <>
      <TripHeader
        trip={trip}
        dateRange={dateRange}
        switcher={switcher}
        ccyView={ccyView}
        onCcyView={setCcyView}
        onShare={onShare}
        shareActive={shareActive}
        note={note}
        readiness={{ open: openCount(readiness), active: checklistOpen, onOpen: () => setChecklistOpen((o) => !o) }}
        menu={(() => {
          // Export PDF joins the trip-level items, before the first divider.
          const cut = menu.indexOf("divider");
          const at = cut < 0 ? menu.length : cut;
          const pdf: MenuItem = { label: "Export PDF", hint: "Print or save the whole trip", onSelect: () => void exportPdf() };
          return [...menu.slice(0, at), pdf, ...menu.slice(at)];
        })()}
      />
      {printing && (
        <PrintTrip
          trip={trip}
          activeVariants={activeVariants}
          dayStarts={dayStarts}
          rates={rates}
          ccy={viewCcy}
          balances={balances}
          txns={txns}
          mapImage={printing.mapImage}
        />
      )}
      {belowHeader}
      <PlannerTabs tab={tab} onTab={setTab} />
      {checklistOpen && (
        <section
          aria-label="What's left"
          className="rounded-xl p-3 mb-4 text-sm"
          style={{ background: C.card, border: `1px solid ${C.border}` }}
        >
          <div className="flex items-center mb-1">
            <b className="flex-1">{openCount(readiness) ? "What's left before the trip" : "Ready to go ✓"}</b>
            <button onClick={() => setChecklistOpen(false)} aria-label="Close checklist" style={{ color: C.sub }}>
              ✕
            </button>
          </div>
          {readiness.length === 0 && (
            <p style={{ color: C.sub }}>Every stop has a way to get there, no place is a guess and every checkpoint is on time.</p>
          )}
          <ul className="space-y-1">
            {readiness.map((item, i) => (
              <li key={`${item.kind}-${i}`}>
                <button
                  onClick={() => goToItem(item)}
                  className="w-full text-left flex items-start gap-2 rounded-lg px-2 py-1.5"
                  style={{ backgroundColor: C.panel }}
                >
                  <span
                    aria-hidden="true"
                    className="mt-1.5 w-2 h-2 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        item.severity === "blocker" ? C.red : item.severity === "warning" ? C.amber : item.severity === "todo" ? C.line : C.ghost,
                    }}
                  />
                  <span className="flex-1">{item.message}</span>
                  <span className="text-xs shrink-0" style={{ color: C.sub }}>
                    {item.kind === "invite" ? "Share ›" : "Go ›"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Day tabs */}
      {tab !== "costs" && (trip.days.length > 1 || canEdit) && (
        <div className="flex gap-2 mb-4 flex-wrap items-center">
          {trip.days.map((d, i) => (
            <button
              key={d.id}
              onClick={() => setDayIdx(i)}
              className="px-3 py-1.5 rounded-lg text-sm font-semibold"
              style={{
                background: i === dayIdx ? C.line : C.card,
                color: i === dayIdx ? C.onLine : C.sub,
                border: `1px solid ${i === dayIdx ? C.line : C.border}`,
              }}
            >
              Day {i + 1}
              <span className="ml-2 text-xs font-normal" style={{ ...mono, opacity: 0.8 }}>
                {d.date.slice(5)}
              </span>
            </button>
          ))}
          {canEdit && (
            <button
              onClick={() => setDayForm(dayForm === "new" ? null : "new")}
              className="text-xs px-2 py-1.5 rounded-lg font-semibold"
              style={{ border: `1px dashed ${C.border}`, background: C.card, color: C.line }}
            >
              + Day
            </button>
          )}
        </div>
      )}
      {tab !== "costs" && canEdit && dayForm !== null && (
        <DayForm
          key={dayForm === "new" ? "new" : dayForm.id}
          trip={trip}
          initial={dayForm === "new" ? null : dayForm}
          defaultDate={nextDate(trip.days[trip.days.length - 1].date)}
          onSave={saveDay}
          onCancel={() => setDayForm(null)}
        />
      )}

      {/* The trip map fills the viewport behind the planner sheet. */}
      <Suspense fallback={null}>
        <TripMap
          trip={trip}
          dayIdx={dayIdx}
          activeVariants={activeVariants}
          rates={rates}
          ccy={trip.currencies[ccyView]}
          onActivate={activateVariant}
          onSelectSlot={selectSlotFromMap}
          focus={mapFocus}
          discover={discoverQuery}
          reach={reachOverlay}
          onUseTrip={canEdit ? addLiveTrip : undefined}
          onMoveStop={canEdit ? moveStop : undefined}
          onAddPlace={canEdit ? (hit) => addPoiSlot({ ...hit.place, title: hit.title }) : undefined}
          tapToAdd={canEdit}
          me={me}
        />
      </Suspense>
      {movedStop && (
        <div
          role="status"
          className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 rounded-xl px-3 py-2 text-sm flex items-center gap-3 shadow-lg"
          style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155" }}
        >
          {movedStop.errors.length ? (
            <span>Couldn't move “{movedStop.title}”: {movedStop.errors.join("; ")}</span>
          ) : (
            <>
              <span>📍 Moved “{movedStop.title}”</span>
              <button
                onClick={() => {
                  const cur = trip.days.flatMap((d) => d.slots).find((sl) => sl.id === movedStop.slotId);
                  if (cur) applyTrip(upsertSlot(trip, day.id, { ...cur, place: movedStop.before }));
                  setMovedStop(null);
                }}
                className="underline font-semibold"
              >
                Undo
              </button>
            </>
          )}
          <button onClick={() => setMovedStop(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {tab === "explore" && (
        <ExplorePanel
          ideas={<IdeasPanel embedded day={day} canEdit={canEdit} onAdd={addPoiSlot} dayLabel={`Day ${dayIdx + 1}`} />}
          nearby={
            <DiscoverPanel
              embedded
              dayLabel={`Day ${dayIdx + 1}`}
          day={day}
          canEdit={canEdit}
          anchorId={discoverAnchorId}
          onAnchorChange={setDiscoverAnchorId}
          onAdd={addPoiSlot}
          onResults={setDiscoverQuery}
          visitAt={(() => {
            const anchor = anchorSlot(day, discoverAnchorId);
            const row = anchor ? schedule.find((r) => r.slot.id === anchor.id) : undefined;
            if (!row) return null;
            const days = Math.floor(row.end / 1440);
            return { weekday: (weekdayOf(day.date) + days) % 7, minutes: row.end - days * 1440, label: fmtTime(row.end) };
          })()}
          reach={
            reachReq && reachSlot && reachBandsState.bands
              ? { slotId: reachSlot.id, origin: reachSlot.place, mode: reachReq.mode, bands: reachBandsState.bands }
              : null
          }
        />
          }
          search={
            <SearchView
              near={day.slots[day.slots.length - 1]?.place ?? day.location ?? null}
              canEdit={canEdit}
              dayLabel={`Day ${dayIdx + 1}`}
              onAdd={addPoiSlot}
            />
          }
        />
      )}
      {tab === "plan" && (
      <div className="mb-6">
      <section className="rounded-xl p-4" style={{ background: C.card, border: `1px solid ${C.border}` }}>
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <h2 className="font-bold flex items-center gap-2 flex-wrap">
            Day {dayIdx + 1} — {day.date}
            {dayWeather && <WeatherBadge weather={dayWeather} place={day.location!.name} />}
          </h2>
          <div className="flex items-center gap-2">
            {canEdit && (
              <Menu
                label={`Day ${dayIdx + 1} actions`}
                trigger="⋯"
                triggerClass="px-2 py-0.5 rounded-lg text-sm font-bold"
                width="w-48"
                items={[
                  { label: "Edit day", hint: "Date, start place, time zone", onSelect: () => setDayForm(day) },
                  { label: "Add a day", onSelect: () => setDayForm("new") },
                  ...(trip.days.length > 1
                    ? ["divider" as const, { label: "Delete this day", tone: "danger" as const, onSelect: removeCurrentDay }]
                    : []),
                ]}
              />
            )}
          <label className="flex items-center gap-2 text-sm" style={{ color: C.sub }}>
            Depart
            <input
              type="time"
              value={fmtTime(dayStart)}
              onChange={(e) => {
                const [h, m] = e.target.value.split(":").map(Number);
                if (!Number.isNaN(h)) setDayStarts((s) => ({ ...s, [day.id]: h * 60 + m }));
              }}
              className="rounded px-2 py-1 text-sm font-semibold"
              style={{ border: `1px solid ${C.border}`, ...mono, color: C.ink }}
            />
          </label>
          </div>
        </div>

        {editError.length > 0 && (
          <div className="rounded-md px-3 py-2 mb-3 text-xs" style={{ background: C.redBg, color: C.red }}>
            {editError.map((e, i) => (
              <div key={i}>• {e}</div>
            ))}
          </div>
        )}

        <div className="relative" style={{ borderLeft: `3px solid ${C.line}`, marginLeft: 8 }}>
          {schedule.map((row, rowIdx) => (
            <Fragment key={row.slot.id}>
            <div
              id={`slot-${row.slot.id}`}
              className="relative pl-5 pb-6"
              data-tour={rowIdx === 0 ? "stop" : undefined}
              onDragOver={canEdit && dragging && dragging !== row.slot.id ? (e) => e.preventDefault() : undefined}
              onDrop={
                canEdit && dragging
                  ? (e) => {
                      e.preventDefault();
                      if (dragging !== row.slot.id) setEditError(applyTrip(moveSlotTo(trip, dragging, rowIdx)));
                      setDragging(null);
                    }
                  : undefined
              }
              style={dragging === row.slot.id ? { opacity: 0.45 } : dragging ? { outline: `1px dashed ${C.border}`, outlineOffset: -2 } : undefined}
            >
              <span
                className="absolute rounded-full"
                style={{ left: -8, top: 4, width: 13, height: 13, background: C.card, border: `3px solid ${C.line}` }}
              />
              <div className="flex items-baseline gap-3 mb-1 flex-wrap pr-16">
                <span className="text-sm font-bold" style={{ ...mono, color: C.line }}>
                  {fmtTime(row.start)}–{fmtTime(row.end)}
                </span>
                {row.tzOffsetMin !== 0 && (
                  <span
                    className="text-xs px-1.5 py-0.5 rounded"
                    style={{ background: C.chip, color: C.sub, ...mono }}
                    title={`Local time here is ${fmtOffset(row.tzOffsetMin)} from the day's start zone${day.tz ? ` (${day.tz})` : ""}`}
                  >
                    🕓 {fmtOffset(row.tzOffsetMin)}
                  </span>
                )}
                {markerNumbers.has(row.slot.id) && (
                  <button
                    onClick={() => focusOnMap(row.slot.id)}
                    title={`Map stop ${markerNumbers.get(row.slot.id)} — show on the map`}
                    className="inline-flex items-center justify-center rounded-full text-xs font-semibold"
                    style={{
                      width: 18,
                      height: 18,
                      background: row.slot.place.estimated ? C.amber : C.line,
                      color: C.onLine,
                    }}
                  >
                    {markerNumbers.get(row.slot.id)}
                  </button>
                )}
                <span className="font-semibold">{row.slot.title}</span>
                {row.slot.openingHours && (() => {
                  const closed = readiness.find((i) => i.kind === "closed" && i.slotId === row.slot.id);
                  return (
                    <span
                      className="text-xs px-1.5 py-0.5 rounded"
                      style={closed ? { background: C.amberBg, color: C.amber } : { background: C.chip, color: C.sub }}
                      title={closed ? closed.message : "Opening hours"}
                    >
                      🕒 {row.slot.openingHours}
                      {closed && <b> · {closed.severity === "warning" ? "closed then" : "closes early"}</b>}
                    </span>
                  );
                })()}
                {row.slot.place.estimated && (
                  <span
                    className="text-xs px-1.5 py-0.5 rounded"
                    style={{ background: C.amberBg, color: C.amber }}
                    title={
                      canEdit
                        ? "This location is a guess — drag its pin on the map to the right spot, or confirm it"
                        : "This location is a guess (e.g. from the v2 upgrade)"
                    }
                  >
                    📍 estimated place
                    {canEdit && (
                      <button
                        onClick={() => moveStop(row.slot.id, row.slot.place)}
                        className="ml-1.5 underline font-semibold"
                        aria-label={`Confirm the location of ${row.slot.title}`}
                      >
                        ✓ confirm
                      </button>
                    )}
                  </span>
                )}
                {reachReq?.slotId === row.slot.id && (
                  <button
                    onClick={() => setReachReq(null)}
                    title="Hide the reach rings"
                    className="text-xs px-1.5 py-0.5 rounded"
                    style={{ border: `1px solid ${C.line}`, background: C.lineSoft, color: C.line }}
                  >
                    ◎ on map ✕
                  </button>
                )}
                <span className="text-xs" style={{ color: C.sub, ...mono }}>
                  {fmtDur(row.duration)}
                </span>
                {row.tzShiftMin !== 0 && (
                  <span className="text-xs font-medium" style={{ color: C.line }}>
                    🕓 clocks {fmtOffset(row.tzShiftMin)}
                  </span>
                )}
              </div>
              {/* Top-right of the row: drag handle (editors, desktop) and the ⋯ menu. */}
              <div className="absolute right-0 top-0 flex items-center gap-1" style={{ zIndex: 2 }}>
                {canEdit && day.slots.length > 1 && (
                  <span
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", row.slot.id);
                      e.dataTransfer.effectAllowed = "move";
                      setDragging(row.slot.id);
                    }}
                    onDragEnd={() => setDragging(null)}
                    title="Drag to reorder"
                    aria-label={`Drag ${row.slot.title} to reorder`}
                    className="hidden lg:inline cursor-grab select-none px-1 text-sm"
                    style={{ color: C.ghost }}
                  >
                    ⋮⋮
                  </span>
                )}
                <Menu
                  label={`${row.slot.title} actions`}
                  trigger="⋯"
                  triggerClass="px-2 py-0.5 rounded-lg text-sm font-bold"
                  width="w-60"
                  items={stopMenu(row, rowIdx)}
                />
              </div>

              {canEdit && needsTransport(schedule[rowIdx - 1]?.slot, row.slot, row.variant) && (
                <div
                  className="rounded-lg px-2.5 py-1.5 mb-2 text-xs flex items-center gap-2 flex-wrap"
                  style={{ background: C.amberBg, color: C.amber }}
                  role="group"
                  aria-label={`How do you get to ${row.slot.title}?`}
                >
                  <span className="flex-1 min-w-40">
                    🧭 How do you get here from {schedule[rowIdx - 1].slot.title}?
                  </span>
                  <button
                    onClick={() => void addWayThere(row.slot.id)}
                    disabled={wayBusy === row.slot.id}
                    className="px-2 py-0.5 rounded font-semibold"
                    style={{ border: `1px solid ${C.amber}`, opacity: wayBusy === row.slot.id ? 0.6 : 1 }}
                  >
                    {wayBusy === row.slot.id ? "Working it out…" : "Walk or drive"}
                  </button>
                  <button
                    onClick={() => void addTransitOption(row.slot)}
                    disabled={transitBusyId === row.slot.id}
                    className="px-2 py-0.5 rounded font-semibold"
                    style={{ border: `1px solid ${C.amber}`, opacity: transitBusyId === row.slot.id ? 0.6 : 1 }}
                  >
                    {transitBusyId === row.slot.id ? "Finding routes…" : "Transit routes"}
                  </button>
                </div>
              )}
              {row.checkpoint && <CheckpointBanner cp={row.checkpoint} />}

              {row.slot.variants.length > 1 ? (
                <div
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                  data-tour={row.slot.id === schedule.find((r) => r.slot.variants.length > 1)?.slot.id ? "options" : undefined}
                >
                  {row.slot.variants.map((v) => (
                    <VariantCard
                      key={v.id}
                      variant={v}
                      active={v.id === row.variant.id}
                      ccyView={ccyView}
                      tripCcy={trip.currencies}
                      rates={rates}
                      rainRisk={!!dayWeather && dayWeather.precipProb >= RAIN_RISK_THRESHOLD}
                      onSelect={() => setActiveVariants((s) => ({ ...s, [row.slot.id]: v.id }))}
                      onFocus={() => focusVariant(row.slot.id, v.id)}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap gap-1">
                  {row.variant.microSteps.map((ms) => (
                    <StepChip key={ms.id} ms={ms} />
                  ))}
                </div>
              )}

              {canEdit && slotForm?.id === row.slot.id && (
                <SlotForm trip={trip} initial={slotForm} onSave={saveSlot} onCancel={() => setSlotForm(null)} />
              )}
              {canEdit && variantForm?.slotId === row.slot.id && (
                <VariantForm
                  initial={variantForm.variant}
                  defaultCurrency={trip.currencies.local}
                  onSave={saveVariant(row.slot.id)}
                  onCancel={() => setVariantForm(null)}
                />
              )}
              {transitChoice?.slotId === row.slot.id && (
                <div
                  className="mt-2 rounded-lg p-2 text-xs"
                  style={{ background: C.panel, border: `1px solid ${C.border}` }}
                  role="group"
                  aria-label="Transit itineraries"
                >
                  <div className="font-semibold mb-1" style={{ color: C.ink }}>
                    {transitChoice.plans.length} ways to get here · departing {transitChoice.departs}
                  </div>
                  <ul className="space-y-1">
                    {transitChoice.plans.map((it, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <span className="flex-1" style={{ color: C.ink }}>
                          {rideSummary(it)}
                          <span style={{ ...mono, color: C.sub }}> · {fmtDur(it.durationMin)}</span>
                        </span>
                        {transitChoice.added.includes(i) ? (
                          <span className="font-semibold" style={{ color: C.ok }}>
                            Added ✓
                          </span>
                        ) : (
                          <button
                            onClick={() => {
                              if (!pickTransit(row.slot.id, it).length)
                                setTransitChoice((c) => (c ? { ...c, added: [...c.added, i] } : c));
                            }}
                            className="px-2 py-0.5 rounded font-semibold"
                            style={{ border: `1px solid ${C.line}`, color: C.line }}
                          >
                            + Add
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                  <button onClick={() => setTransitChoice(null)} className="mt-1 underline" style={{ color: C.sub }}>
                    Done
                  </button>
                </div>
              )}
              {transitError?.slotId === row.slot.id && (
                <div className="text-xs mt-1" style={{ color: C.amber }}>
                  {transitError.message}
                </div>
              )}
            </div>
            {canEdit && (
              // Positioned so it paints over the row's bottom padding it sits in.
              <div className="relative pl-5 -mt-4 mb-3" style={{ zIndex: 1 }}>
                {newStopAfter === row.slot.id ? (
                  <SlotForm
                    trip={trip}
                    initial={null}
                    suggestedPlace={row.slot.place ? { ...row.slot.place, estimated: true } : guessPlace(trip, day.id)}
                    onSave={saveNewStop}
                    onCancel={() => setNewStopAfter(null)}
                  />
                ) : (
                  <button
                    onClick={() => openNewStop(row.slot.id)}
                    data-tour={rowIdx === 0 ? "add-stop" : undefined}
                    className="text-xs px-2 py-0.5 rounded-md font-semibold"
                    style={{ border: `1px dashed ${C.border}`, background: "transparent", color: C.line }}
                  >
                    + Add stop {rowIdx === schedule.length - 1 ? "" : "here"}
                  </button>
                )}
              </div>
            )}
            </Fragment>
          ))}
        </div>
        {day.slots.length === 1 && (
          <div className="rounded-lg p-3 mt-1 mb-2 text-sm" style={{ background: C.panel, color: C.sub }}>
            {canEdit ? (
              <>
                Only your starting point so far. Add a stop with the line above, tap the map, or pick places in{" "}
                <button onClick={() => setTab("explore")} className="underline font-semibold" style={{ color: C.line }}>
                  Explore
                </button>
                .
              </>
            ) : (
              "Nothing planned after the start yet."
            )}
          </div>
        )}
        <p className="text-xs mt-1" style={{ color: C.sub }}>
          Change the departure time or pick another option — every later time and the checkpoint buffers recalculate instantly.
        </p>
      </section>
      </div>
      )}

      {/* Ledger */}
      {tab === "costs" && (
      <section className="rounded-xl p-4" style={{ background: C.card, border: `1px solid ${C.border}` }}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold">Shared ledger</h2>
          {canEdit && (
            <button
              onClick={() => setExpenseForm(expenseForm === "new" ? null : "new")}
              className="px-3 py-1 rounded-lg text-sm font-semibold"
              style={{ border: `1px solid ${C.border}`, background: C.card, color: C.line }}
            >
              + Add expense
            </button>
          )}
        </div>
        {expenseForm === "new" && (
          <ExpenseForm trip={trip} initial={null} onSave={saveExpense} onCancel={() => setExpenseForm(null)} />
        )}
        {trip.expenses.length === 0 && expenseForm !== "new" && (
          <div className="rounded-lg p-3 mb-3 text-sm" style={{ background: C.panel, color: C.sub }}>
            No expenses yet.{" "}
            {canEdit ? "Add what you paid — tickets, meals, the apartment — and Wayfork works out who owes whom." : "Expenses added by editors show up here."}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 mb-4" data-tour="totals">
          {(
            [
              ["Paid expenses", expensesEUR],
              ["Chosen options", variantCostEUR],
              ["Projected total", projectedEUR],
            ] as const
          ).map(([label, eur], idx) => (
            <div key={label} className="rounded-lg p-3" style={{ background: idx === 2 ? C.lineSoft : C.panel }}>
              <div className="text-xs mb-1" style={{ color: C.sub }}>
                {label}
              </div>
              <div className="font-bold" style={mono}>
                {money(convert(eur, "EUR", viewCcy, rates), viewCcy)}
              </div>
            </div>
          ))}
        </div>

        {(["pre-trip", "mid-trip"] as const).map((phase) => (
          <div key={phase} className="mb-3">
            <div className="text-xs font-bold uppercase tracking-wide mb-1" style={{ color: C.sub }}>
              {phase.replace("-", " ")}
            </div>
            {trip.expenses
              .filter((e) => e.phase === phase)
              .map((e) =>
                expenseForm !== "new" && expenseForm?.id === e.id ? (
                  <ExpenseForm
                    key={e.id}
                    trip={trip}
                    initial={e}
                    onSave={saveExpense}
                    onCancel={() => setExpenseForm(null)}
                  />
                ) : (
                  <div key={e.id} className="flex items-center justify-between py-1.5 text-sm" style={{ borderBottom: `1px solid ${C.border}` }}>
                    <div>
                      {e.label}
                      <span className="ml-2 text-xs" style={{ color: C.sub }}>
                        {pName(e.payerId)} paid · {e.split.type}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {e.estimated && <EstBadge />}
                      <span style={mono}>{money(convert(e.amount, e.currency, viewCcy, rates), viewCcy)}</span>
                      {canEdit && (
                        <>
                          <button
                            onClick={() => setExpenseForm(e)}
                            title="Edit expense"
                            className="text-xs px-1.5 py-0.5 rounded"
                            style={{ border: `1px solid ${C.border}`, color: C.sub }}
                          >
                            ✎
                          </button>
                          <button
                            onClick={() => onTripChange(removeExpense(trip, e.id))}
                            title="Delete expense"
                            className="text-xs px-1.5 py-0.5 rounded"
                            style={{ border: `1px solid ${C.border}`, color: C.red }}
                          >
                            ✕
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              )}
          </div>
        ))}

        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-lg p-3" style={{ background: C.panel }}>
            <div className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: C.sub }}>
              Net balances
            </div>
            {trip.participants.map((p) => {
              const v = balances[p.id];
              return (
                <div key={p.id} className="flex justify-between text-sm py-0.5">
                  <span>{p.name}</span>
                  <span style={{ ...mono, color: v >= 0 ? C.ok : C.red }}>
                    {v >= 0 ? "+" : ""}
                    {money(convert(v, "EUR", viewCcy, rates), viewCcy)}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="rounded-lg p-3" style={{ background: C.lineSoft }}>
            <div className="text-xs font-bold uppercase tracking-wide mb-2" style={{ color: C.line }}>
              Settle up
            </div>
            {txns.length === 0 ? (
              <div className="text-sm" style={{ color: C.sub }}>
                All square.
              </div>
            ) : (
              txns.map((t, i) => (
                <div key={i} className="text-sm py-0.5">
                  <b>{pName(t.from)}</b> owes <b>{pName(t.to)}</b>{" "}
                  <span style={mono}>{money(convert(t.amountEUR, "EUR", viewCcy, rates), viewCcy)}</span>
                </div>
              ))
            )}
          </div>
        </div>
        <p className="text-xs mt-3" style={{ color: C.sub }}>
          Balances cover paid expenses only; active variant costs are projected and split equally once spent. Rates: {ratesLabel} (EUR pivot). Storage: {storeLabel}.
        </p>
      </section>
      )}

      {tab === "go" && (
        <GoPanel
          inline
          day={day}
          dayLabel={`Day ${dayIdx + 1}`}
          rows={schedule}
          onPosition={setMe}
          onClose={() => setTab("plan")}
          onShiftDay={canEdit ? shiftDay : undefined}
          onKeepPlace={canEdit ? (at, after) => void keepPlace(at, after) : undefined}
        />
      )}
    </>
  );
}
