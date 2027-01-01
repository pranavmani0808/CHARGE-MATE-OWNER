import { supabase } from "./supabase";

const db = () => {
  if (!supabase) throw new Error("Accounts are not set up yet.");
  return supabase;
};

function check<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

export const CONNECTOR_TYPES = ["CCS2", "Type 2", "CHAdeMO", "Bharat DC-001"] as const;
export const MAX_PHOTOS = 3;
const BUCKET = "station-photos";

export interface Charger {
  type: string;
  kw: number;
  count: number;
}

export interface Submission {
  id: string;
  station_name: string;
  status: "pending" | "approved" | "rejected";
  admin_note: string;
  photos: string[];
}

export const mySubmissions = async (userId: string) =>
  check(
    await db()
      .from("station_submissions")
      .select("id, station_name, status, admin_note, photos")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ) as Submission[];

/** Redrawn at 1600px: small to upload, and the camera's hidden data (such as GPS) is left behind. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`${file.name} is not a photo this browser can read. Use a JPG or PNG.`);
  });
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.82));
  if (!blob) throw new Error(`Could not prepare ${file.name}.`);
  return blob;
}

export interface NewStation {
  station_name: string;
  address: string;
  town: string;
  lat: number;
  lng: number;
  connectors: Charger[];
  price_per_kwh: number | null;
  contact_name: string;
  phone: string;
}

export async function sendStation(userId: string, station: NewStation, files: File[]) {
  const paths: string[] = [];
  const bucket = db().storage.from(BUCKET);
  try {
    for (const file of files) {
      const path = `${userId}/${crypto.randomUUID()}.jpg`;
      check(await bucket.upload(path, await shrink(file), { contentType: "image/jpeg" }));
      paths.push(path);
    }
    check(
      await db()
        .from("station_submissions")
        .insert({ ...station, photos: paths }),
    );
  } catch (error) {
    if (paths.length) await bucket.remove(paths);
    throw error;
  }
}

export async function withdrawSubmission(s: Submission) {
  check(await db().from("station_submissions").delete().eq("id", s.id));
  await db().storage.from(BUCKET).remove(s.photos);
}
