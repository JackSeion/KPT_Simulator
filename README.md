# KPT Prototype

## Backend (Node.js)

```bash
cd backend
npm install
npm run dev
```

API: `POST http://localhost:4000/simulate`

Sample body:

```json
{
  "orderTime": "20:00",
  "prepTime": 10,
  "travelTime": 5,
  "waitTimes": [4, 6, 10],
  "riderDensity": 6,
  "timeOfDay": "dinner"
}
```

## Frontend (React + Chart.js)

```bash
cd frontend
npm install
npm run dev
```

UI: `http://localhost:5173`

