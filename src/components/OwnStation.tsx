import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  CONNECTOR_TYPES,
  MAX_PHOTOS,
  mySubmissions,
  sendStation,
  withdrawSubmission,
} from "@/lib/submissions";

/** Stations this person sent in that are not approved. Approved ones appear as dashboards. */
export function SentStations({ userId }: { userId: string }) {
  const client = useQueryClient();
  const sent = useQuery({
    queryKey: ["my-submissions", userId],
    queryFn: () => mySubmissions(userId),
    refetchInterval: (q) => (q.state.data?.some((s) => s.status === "pending") ? 60_000 : false),
  });
  const withdraw = useMutation({
    mutationFn: withdrawSubmission,
    onSettled: () => void client.invalidateQueries({ queryKey: ["my-submissions"] }),
  });
  return (
    <>
      {sent.isError && (
        <p role="alert" className="text-sm text-destructive">
          Could not load the stations you sent.
        </p>
      )}
      {sent.data
        ?.filter((s) => s.status !== "approved")
        .map((s) => (
          <section key={s.id} className="rounded-lg border border-border bg-card p-5 text-sm">
            <h2 className="text-lg font-semibold">{s.station_name}</h2>
            <p className="mt-2 text-muted-foreground">
              {s.status === "pending"
                ? "Sent to ChargeMate. Drivers will see it after an admin approves it."
                : `Not approved. ${s.admin_note || "Check the details and send it again."}`}
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              disabled={withdraw.isPending}
              onClick={() => withdraw.mutate(s)}
            >
              {s.status === "pending" ? "Withdraw" : "Remove"}
            </Button>
          </section>
        ))}
      {withdraw.error && (
        <p role="alert" className="text-sm text-destructive">
          {withdraw.error.message}
        </p>
      )}
    </>
  );
}

export function StationForm({ userId, onDone }: { userId: string; onDone: () => void }) {
  const client = useQueryClient();
  const [rows, setRows] = useState([0]);
  const [at, setAt] = useState({ lat: "", lng: "" });
  const [problem, setProblem] = useState("");
  const send = useMutation({
    mutationFn: ({ station, files }: Parameters<typeof toArgs>[0]) =>
      sendStation(userId, station, files),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["my-submissions"] });
      onDone();
    },
  });

  const locate = () => {
    setProblem("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setAt({ lat: coords.latitude.toFixed(6), lng: coords.longitude.toFixed(6) }),
      () => setProblem("Could not read your location. Type it in from Google Maps instead."),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "").trim();
    const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length < 1 || files.length > MAX_PHOTOS) {
      setProblem(`Choose 1 to ${MAX_PHOTOS} photos.`);
      return;
    }
    setProblem("");
    send.mutate(
      toArgs({
        files,
        station: {
          station_name: text("station_name"),
          address: text("address"),
          town: text("town"),
          lat: Number(at.lat),
          lng: Number(at.lng),
          connectors: rows.map((i) => ({
            type: text(`type${i}`),
            kw: Number(text(`kw${i}`)),
            count: Number(text(`count${i}`)),
          })),
          price_per_kwh: Number(text("price")) || null,
          contact_name: text("contact_name"),
          phone: text("phone"),
        },
      }),
    );
  };

  const field = (
    name: string,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <label className="block text-sm font-medium">
      {label}
      <input name={name} required className="field-input mt-2" {...props} />
    </label>
  );

  return (
    <form
      onSubmit={submit}
      className="max-w-2xl space-y-5 rounded-lg border border-border bg-card p-5 md:p-6"
    >
      <div>
        <h2 className="text-lg font-semibold">Add your station</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          An admin checks it before drivers see it. The name, address, chargers, price and photos
          are public. Your name and phone are not.
        </p>
      </div>
      {field("station_name", "Station name", { minLength: 3, maxLength: 120 })}
      {field("address", "Full address", { minLength: 5, maxLength: 300 })}
      {field("town", "Town or city", { minLength: 2, maxLength: 60 })}
      <fieldset>
        <legend className="text-sm font-medium">Where the charger stands</legend>
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={locate}>
          Use my current location
        </Button>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {field("lat", "Latitude", {
            type: "number",
            step: "any",
            min: 6,
            max: 37.5,
            value: at.lat,
            onChange: (e) => setAt({ ...at, lat: e.target.value }),
          })}
          {field("lng", "Longitude", {
            type: "number",
            step: "any",
            min: 68,
            max: 97.5,
            value: at.lng,
            onChange: (e) => setAt({ ...at, lng: e.target.value }),
          })}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-sm font-medium">Chargers and power</legend>
        {rows.map((i) => (
          <div key={i} className="mt-3 grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
            <label className="block text-sm font-medium">
              Type
              <select name={`type${i}`} className="field-input mt-2">
                {CONNECTOR_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            {field(`kw${i}`, "Power (kW)", { type: "number", min: 1, max: 500, step: "any" })}
            {field(`count${i}`, "How many guns", {
              type: "number",
              min: 1,
              max: 20,
              defaultValue: 1,
            })}
            {rows.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setRows(rows.filter((r) => r !== i))}
              >
                Remove
              </Button>
            )}
          </div>
        ))}
        {rows.length < 8 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => setRows([...rows, Math.max(...rows) + 1])}
          >
            Add another charger type
          </Button>
        )}
      </fieldset>
      {field("price", "Price per kWh (₹, optional)", {
        type: "number",
        min: 1,
        max: 100,
        step: "0.01",
        required: false,
      })}
      <label className="block text-sm font-medium">
        Photos of the station (1 to {MAX_PHOTOS})
        <input
          name="photos"
          type="file"
          accept="image/*"
          multiple
          required
          className="mt-2 block w-full text-sm"
        />
      </label>
      {field("contact_name", "Your name", { maxLength: 80, autoComplete: "name" })}
      {field("phone", "Phone we can check with", {
        type: "tel",
        autoComplete: "tel",
        pattern: "\\+?[0-9 \\(\\)\\-]{7,20}",
        title: "7 to 20 digits",
      })}
      {(problem || send.error) && (
        <p role="alert" className="text-sm text-destructive">
          {problem || send.error?.message}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" variant="lime" className="h-11" disabled={send.isPending}>
          {send.isPending ? "Sending…" : "Send for approval"}
        </Button>
        <Button type="button" variant="ghost" className="h-11" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

const toArgs = (a: { station: Parameters<typeof sendStation>[1]; files: File[] }) => a;
