import { ALL_DIRECTORY_STATIONS, type Station } from "./demo-data";
import type { StaffState } from "./station-live";
import { supabase } from "./supabase";

/** Reads and writes behind the driver, station owner and admin pages. Access rules live in the database. */

const db = () => {
  if (!supabase) throw new Error("Accounts are not available on this site yet.");
  return supabase;
};

/** Messages the database writes for people carry code P0001; anything else stays in the console. */
function check<T>(result: { data: T; error: { code?: string; message: string } | null }): T {
  if (!result.error) return result.data;
  console.error(result.error.message);
  throw new Error(
    result.error.code === "P0001"
      ? result.error.message
      : "That was not saved. Check your connection, then try again.",
  );
}

const BY_ID = new Map(ALL_DIRECTORY_STATIONS.map((s) => [s.id, s]));
export const stationById = (id: string): Station | undefined => BY_ID.get(id);

export type RequestStatus = "waiting" | "ready" | "busy" | "down" | "cancelled";

export interface ChargeRequest {
  id: string;
  created_at: string;
  user_id: string;
  station_id: string;
  station_name: string;
  driver_name: string;
  car: string;
  connector: string;
  arrive_at: string;
  phone: string | null;
  status: RequestStatus;
  reply_note: string;
  replied_at: string | null;
  added_by_station: boolean;
}

export const cancelRequest = async (id: string) => {
  check(await db().rpc("cancel_charge_request", { request: id }));
};

export interface StationClaim {
  id: string;
  created_at: string;
  station_id: string;
  station_name: string;
  user_id: string;
  contact_name: string;
  phone: string;
  proof: string;
  status: "pending" | "approved" | "rejected";
}

export interface StationNumbers {
  station_id: string;
  directions: number;
  wants: number;
  trips: number;
  requests: number;
}

export const myClaims = async (userId: string) =>
  check(
    await db().from("station_claims").select("*").eq("user_id", userId).order("created_at"),
  ) as StationClaim[];

export const claimStation = async (
  claim: Pick<StationClaim, "station_id" | "station_name" | "contact_name" | "phone" | "proof">,
) => {
  const result = await db().from("station_claims").insert(claim);
  if (result.error?.code === "23505") throw new Error("You have already asked for this station.");
  check(result);
};

export const withdrawClaim = async (id: string) => {
  check(await db().from("station_claims").delete().eq("id", id));
};

export const stationRequests = async (stationId: string) =>
  check(
    await db()
      .from("charge_requests")
      .select("*")
      .eq("station_id", stationId)
      .gte("arrive_at", new Date(Date.now() - 24 * 3600_000).toISOString())
      .order("arrive_at")
      .limit(100),
  ) as ChargeRequest[];

export const replyToRequest = async (id: string, answer: "ready" | "busy" | "down") => {
  check(await db().rpc("reply_charge_request", { request: id, answer, answer_note: "" }));
};

export const setStationState = async (station: string, state: StaffState, note: string) => {
  check(
    await db().rpc("set_station_state", {
      station,
      new_state: state,
      new_note: note.slice(0, 140),
    }),
  );
};

export const setStationPhone = async (station: string, phone: string) => {
  check(await db().rpc("set_station_phone", { station, new_phone: phone }));
};

export const setStationOffer = async (station: string, kw: number | null, price: number | null) => {
  check(await db().rpc("set_station_offer", { station, new_kw: kw, new_price: price }));
};

export const addStationBooking = async (booking: {
  station: string;
  station_title: string;
  arrives: string;
  vehicle: string;
  contact: string | null;
}) => {
  check(await db().rpc("add_station_booking", booking));
};

export const stationNumbers = async () =>
  check(await db().rpc("station_numbers")) as StationNumbers[];
