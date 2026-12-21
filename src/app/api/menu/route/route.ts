import { asFiniteNumber } from "@/lib/http";
import { fetchRoadRoute } from "@/lib/geo/osrm-route";
import { isValidLatitude, isValidLongitude } from "@/lib/geo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const fromLat = asFiniteNumber(url.searchParams.get("fromLat"));
  const fromLng = asFiniteNumber(url.searchParams.get("fromLng"));
  const toLat = asFiniteNumber(url.searchParams.get("toLat"));
  const toLng = asFiniteNumber(url.searchParams.get("toLng"));

  if (
    fromLat == null ||
    fromLng == null ||
    toLat == null ||
    toLng == null ||
    !isValidLatitude(fromLat) ||
    !isValidLongitude(fromLng) ||
    !isValidLatitude(toLat) ||
    !isValidLongitude(toLng)
  ) {
    return Response.json({ ok: false, error: "invalid" }, { status: 400 });
  }

  try {
    const route = await fetchRoadRoute(fromLat, fromLng, toLat, toLng);
    return Response.json({ ok: true, route });
  } catch {
    return Response.json({
      ok: true,
      route: {
        coordinates: [
          [fromLat, fromLng],
          [toLat, toLng],
        ],
        distanceM: 0,
        durationS: 0,
      },
    });
  }
}
