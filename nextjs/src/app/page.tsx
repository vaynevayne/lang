export default function Page() {
  return (
    <main style={{ padding: 24, fontFamily: 'system-ui' }}>
      <h1>{process.env.NEXT_PUBLIC_APP_NAME || 'Trip Planner'}</h1>
      <p>API: {process.env.NEXT_PUBLIC_API_BASE || '/api'}</p>
      <ul>
        <li>/api/trip/plan</li>
        <li>/api/map/poi</li>
        <li>/api/map/weather</li>
        <li>/api/map/route</li>
        <li>/api/poi/detail/:poi_id</li>
        <li>/api/poi/photo?name=</li>
      </ul>
    </main>
  )
}
