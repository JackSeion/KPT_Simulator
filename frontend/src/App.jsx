import { useEffect, useMemo, useState } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
} from "chart.js";
import { Bar } from "react-chartjs-2";

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const API_BASE = "http://localhost:4000";

const defaultPayload = {
  orderTime: "20:00",
  prepTime: 10,
  itemCount: 1,
  travelTime: 5,
  waitTimes: [4, 6, 10],
  riderDensity: 6,
  timeOfDay: "dinner"
};

export default function App() {
  const [payload, setPayload] = useState(defaultPayload);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [datasetOrders, setDatasetOrders] = useState([]);
  const [selectedOrderId, setSelectedOrderId] = useState("");

  const chartData = useMemo(() => {
    const oldWait = result?.oldWait ?? 8;
    const newWait = result?.newWait ?? 0;
    return {
      labels: ["Current", "Yours"],
      datasets: [
        {
          label: "Wait Time (min)",
          data: [oldWait, newWait],
          backgroundColor: ["#f97316", "#16a34a"],
          borderRadius: 8
        }
      ]
    };
  }, [result]);

  async function runSimulation() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payload,
          orderId: selectedOrderId || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Simulation failed");
      setResult(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    async function loadDatasetOrders() {
      try {
        const res = await fetch(`${API_BASE}/dataset/orders`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load dataset");
        setDatasetOrders(data.items || []);
      } catch (e) {
        setError(e.message);
      }
    }
    loadDatasetOrders();
  }, []);

  function applyDatasetOrder(orderId) {
    const row = datasetOrders.find((x) => x.orderId === orderId);
    if (!row) return;
    setPayload({
      orderTime: row.orderTime,
      prepTime: Math.round(row.prepTime),
      itemCount: row.itemCount,
      travelTime: Math.round(row.travelTime),
      waitTimes: row.waitTimes.map((v) => Math.round(v)),
      riderDensity: row.riderDensity,
      timeOfDay: row.timeOfDay
    });
  }

  return (
    <div className="page">
      <div className="card">
        <h1>KPT Simulator</h1>
        <div className="grid">
          <section className="panel">
            <h2>Input Panel</h2>

            <label>
              Order Time
              <input
                type="time"
                value={payload.orderTime}
                onChange={(e) => setPayload({ ...payload, orderTime: e.target.value })}
              />
            </label>

            <label>
              Dataset Order
              <select
                value={selectedOrderId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedOrderId(id);
                  applyDatasetOrder(id);
                }}
              >
                <option value="">Manual Input</option>
                {datasetOrders.map((o) => (
                  <option key={o.orderId} value={o.orderId}>
                    {o.orderId} ({o.orderTime})
                  </option>
                ))}
              </select>
            </label>

            <label>
              Travel Time: <b>{payload.travelTime} min</b>
              <input
                type="range"
                min="1"
                max="20"
                value={payload.travelTime}
                onChange={(e) =>
                  setPayload({ ...payload, travelTime: Number(e.target.value) })
                }
              />
            </label>

            <label>
              Prep Time: <b>{payload.prepTime} min</b>
              <input
                type="range"
                min="1"
                max="30"
                value={payload.prepTime}
                onChange={(e) => setPayload({ ...payload, prepTime: Number(e.target.value) })}
              />
            </label>

            <label>
              Number of Items: <b>{payload.itemCount}</b>
              <input
                type="range"
                min="1"
                max="10"
                value={payload.itemCount}
                onChange={(e) => setPayload({ ...payload, itemCount: Number(e.target.value) })}
              />
            </label>

            <label>
              Rider Density: <b>{payload.riderDensity}</b>
              <input
                type="range"
                min="1"
                max="8"
                value={payload.riderDensity}
                onChange={(e) =>
                  setPayload({ ...payload, riderDensity: Number(e.target.value) })
                }
              />
            </label>

            <div>
              <span>Wait Times (oldest -> latest)</span>
              <div className="wait-grid">
                {payload.waitTimes.map((value, idx) => (
                  <input
                    key={idx}
                    type="number"
                    min="0"
                    max="30"
                    value={value}
                    onChange={(e) => {
                      const next = [...payload.waitTimes];
                      next[idx] = Number(e.target.value);
                      setPayload({ ...payload, waitTimes: next });
                    }}
                  />
                ))}
              </div>
            </div>

            <label>
              Time of Day
              <select
                value={payload.timeOfDay}
                onChange={(e) => setPayload({ ...payload, timeOfDay: e.target.value })}
              >
                <option value="dinner">Dinner</option>
                <option value="lunch">Lunch</option>
                <option value="other">Other</option>
              </select>
            </label>

            <button onClick={runSimulation} disabled={loading}>
              {loading ? "Simulating..." : "Run Simulation"}
            </button>
            {error ? <p className="error">{error}</p> : null}
          </section>

          <section className="panel">
            <h2>Output Panel</h2>
            <p>
              Rush Score: <b>{result?.rushScore ?? "-"}</b>
            </p>
            <p>
              KPT: <b>{payload.prepTime} min</b> -> <b>{result?.finalKPT ?? "-"} min</b>
            </p>
            <p>
              Item Adjusted KPT: <b>{result?.itemAdjustedKPT ?? "-"} min</b>
            </p>
            <p>
              Dispatch Time: <b>{result?.dispatchTime ?? "-"}</b>
            </p>
            <p>
              Avg Wait Signal: <b>{result?.avgWait ?? "-"} min</b>
            </p>
            <p>
              Wait Reduction: <b>{result?.oldWait ?? "-"} min</b> ->{" "}
              <b>{result?.newWait ?? "-"} min</b>
            </p>
          </section>
        </div>

        <section className="panel chart-panel">
          <h2>Wait Time Comparison</h2>
          <Bar
            data={chartData}
            options={{
              responsive: true,
              plugins: { legend: { display: false } },
              scales: { y: { beginAtZero: true, title: { display: true, text: "Minutes" } } }
            }}
          />
        </section>
      </div>
    </div>
  );
}
