import express from "express";
import cors from "cors";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const app = express();
const PORT = process.env.PORT || 4000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATASET_PATH =
  process.env.DATASET_PATH ||
  path.resolve(__dirname, "../data/mskis_orders_dataset.csv");

app.use(cors());
app.use(express.json());

function parseTimeToMinutes(time) {
  const [h, m] = String(time).split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function minutesToTime(totalMinutes) {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function parseCsv(content) {
  const lines = content.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",");
  return lines.slice(1).map((line) => {
    const parts = line.split(",");
    const row = {};
    headers.forEach((h, i) => {
      row[h] = parts[i] ?? "";
    });
    return row;
  });
}

function getTimeOfDayFromHour(hour) {
  if (hour >= 19 && hour <= 22) return "dinner";
  if (hour >= 12 && hour <= 15) return "lunch";
  return "other";
}

function toOrderTime(timeStr) {
  if (!timeStr) return null;
  const dt = String(timeStr).trim();
  if (dt.includes(" ")) return dt.split(" ")[1]?.slice(0, 5) || null;
  if (dt.length >= 5) return dt.slice(0, 5);
  return null;
}

function safeNum(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function loadDataset() {
  try {
    const raw = fs.readFileSync(DATASET_PATH, "utf8");
    const rows = parseCsv(raw);
    const normalized = rows.map((r) => ({
      orderId: r.order_id,
      restaurantId: r.restaurant_id,
      orderTimeRaw: r.order_time,
      orderTime: toOrderTime(r.order_time),
      hour: safeNum(r.hour_of_day, 0),
      prepTime: safeNum(r.base_prep_time_min, 10),
      itemCount: safeNum(r.num_items, 1),
      travelTime: safeNum(r.rider_travel_time_min, 5),
      riderWait: safeNum(r.rider_wait_time_min, 0),
      riderDensity: safeNum(r.riders_clustered_nearby, 1),
      timeOfDay: getTimeOfDayFromHour(safeNum(r.hour_of_day, 0))
    }));

    const historyByRestaurant = new Map();
    const sorted = [...normalized].sort((a, b) =>
      String(a.orderTimeRaw).localeCompare(String(b.orderTimeRaw))
    );

    sorted.forEach((row) => {
      const key = row.restaurantId;
      if (!historyByRestaurant.has(key)) historyByRestaurant.set(key, []);
      const history = historyByRestaurant.get(key);
      const last3 = history.slice(-3);
      const waits = last3.map((x) => x.riderWait);
      while (waits.length < 3) waits.unshift(row.riderWait);
      row.waitTimes = waits;
      history.push(row);
    });

    return normalized;
  } catch {
    return [];
  }
}

const datasetOrders = loadDataset();
const orderMap = new Map(datasetOrders.map((o) => [o.orderId, o]));

app.post("/simulate", (req, res) => {
  const {
    orderId,
    orderTime,
    prepTime,
    itemCount,
    travelTime,
    waitTimes,
    riderDensity,
    timeOfDay
  } = req.body || {};

  const source = orderId ? orderMap.get(orderId) : null;
  const resolvedOrderTime = orderTime ?? source?.orderTime;
  const resolvedPrepTime = prepTime ?? source?.prepTime;
  const resolvedItemCount = itemCount ?? source?.itemCount;
  const resolvedTravelTime = travelTime ?? source?.travelTime;
  const resolvedWaitTimes = Array.isArray(waitTimes) ? waitTimes : source?.waitTimes;
  const resolvedRiderDensity = riderDensity ?? source?.riderDensity;
  const resolvedTimeOfDay = timeOfDay ?? source?.timeOfDay;

  if (
    !resolvedOrderTime ||
    !Array.isArray(resolvedWaitTimes) ||
    resolvedWaitTimes.length !== 3 ||
    !Number.isFinite(resolvedPrepTime) ||
    !Number.isFinite(resolvedItemCount) ||
    !Number.isFinite(resolvedTravelTime) ||
    !Number.isFinite(resolvedRiderDensity)
  ) {
    return res.status(400).json({
      error:
        "Invalid payload. Provide manual fields or a valid orderId from dataset."
    });
  }

  const orderMinutes = parseTimeToMinutes(resolvedOrderTime);
  if (orderMinutes === null) {
    return res.status(400).json({ error: "Invalid orderTime. Use HH:MM format." });
  }

  const avgWait =
    0.5 * resolvedWaitTimes[2] + 0.3 * resolvedWaitTimes[1] + 0.2 * resolvedWaitTimes[0];

  const waitScore = avgWait / 10;
  const densityScore = resolvedRiderDensity / 8;
  const timeScore = resolvedTimeOfDay === "dinner" ? 0.9 : 0.5;

  const rush = 0.35 * waitScore + 0.25 * densityScore + 0.2 * 0.7 + 0.2 * timeScore;

  const baseItemTime = resolvedPrepTime;
  const itemAdjustedKPT = baseItemTime + (resolvedItemCount - 1) * 1.5;

  let finalKPT = itemAdjustedKPT;
  if (rush > 0.7) {
    finalKPT *= 1.3;
  } else if (rush < 0.4) {
    finalKPT *= 0.9;
  }
  finalKPT = Math.round(finalKPT);

  const dispatchMinutes = orderMinutes + finalKPT - resolvedTravelTime;
  const foodReadyTime = orderMinutes + finalKPT;
  const arrivalTime = dispatchMinutes + resolvedTravelTime;
  const oldDispatch = resolvedOrderTime;
  const oldWait = Math.max(finalKPT - resolvedTravelTime, 0);
  const newWait = Math.max(0, foodReadyTime - arrivalTime);

  return res.json({
    avgWait: Number(avgWait.toFixed(1)),
    rushScore: Number(rush.toFixed(2)),
    itemAdjustedKPT: Number(itemAdjustedKPT.toFixed(1)),
    finalKPT,
    dispatchTime: minutesToTime(dispatchMinutes),
    oldDispatch,
    oldWait: Math.round(oldWait),
    newWait,
    sourceOrderId: source?.orderId || null
  });
});

app.get("/dataset/orders", (_, res) => {
  const items = datasetOrders.slice(0, 500).map((o) => ({
    orderId: o.orderId,
    orderTime: o.orderTime,
    prepTime: Number(o.prepTime.toFixed(1)),
    itemCount: o.itemCount,
    travelTime: Number(o.travelTime.toFixed(1)),
    waitTimes: o.waitTimes,
    riderDensity: o.riderDensity,
    timeOfDay: o.timeOfDay
  }));
  res.json({ count: datasetOrders.length, items });
});

app.get("/health", (_, res) => {
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});
