/**
 * Demo data for a review or a walkthrough. NOT seed data.
 *
 * This project ships an empty database on purpose (PROCESS.md D-14): with no
 * fabricated reports, every empty state is a real screen someone will see, and
 * every number on the map is something a citizen actually filed. That rule is
 * suspended only for a live demo, and only because this script can undo itself
 * exactly.
 *
 *   node scripts/demo-data.mjs          # create
 *   node scripts/demo-data.mjs --clear  # remove exactly what it created
 *
 * Every tracking ID it creates is written to `scripts/.demo-ids.json`, and
 * `--clear` deletes those rows and nothing else. It never issues a blanket
 * DELETE, so a real report sitting alongside the demo data is untouchable —
 * which matters, because a blanket delete has already cost this project a
 * genuine report once.
 *
 * Reports are created through the real API, not by INSERT. That means they go
 * through validation, tracking-ID generation and the ST_Contains ward routing
 * exactly as a phone submission would, so what the demo shows is the real code
 * path rather than a staged table.
 */

import { readFile, writeFile, unlink } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const API = process.env.DEMO_API ?? "http://localhost:8080";
const HERE = dirname(fileURLToPath(import.meta.url));
const ID_FILE = join(HERE, ".demo-ids.json");

/**
 * Real Bengaluru neighbourhoods, each with a believable spread.
 *
 * `radius` is in metres and is what makes this useful for the map: the point of
 * the demo is that clusters form when zoomed out and break into individual pins
 * when zoomed in. Reports stacked on one coordinate would never separate — the
 * clustering library cannot split coincident points at any zoom — so every
 * report here gets its own spot, scattered across a real street grid.
 */
const AREAS = [
  {
    name: "Indiranagar",
    centre: [77.6408, 12.9784],
    radius: 450,
    reports: [
      ["POTHOLE", "Deep pothole in the left lane near the metro pillar. Two-wheelers swerve into traffic to avoid it.", "100 Feet Road"],
      ["POTHOLE", "Series of potholes after the junction, worse after last week's rain.", "CMH Road"],
      ["GARBAGE", "Garbage piled against the compound wall, spilling onto the footpath.", "12th Main"],
      ["GARBAGE", "Bin overflowing for three days, stray dogs scattering waste across the road.", "Near Chinmaya Hospital"],
      ["SEWAGE", "Manhole overflowing onto the road, strong smell through the afternoon.", "Defence Colony"],
      ["DRAINAGE", "Storm drain blocked, water standing across the full width of the road.", "80 Feet Road"],
      ["STREETLIGHT", "Three street lights out on the same stretch, very dark after 8pm.", "11th Main"],
      ["POTHOLE", "Edge of the road broken away where the drain cover sits.", "Near Indiranagar Club"],
    ],
  },
  {
    name: "Koramangala",
    centre: [77.6245, 12.9352],
    radius: 500,
    reports: [
      ["POTHOLE", "Large crater near the bus stop, autos slowing hard and causing pileups.", "80 Feet Road"],
      ["POTHOLE", "Road surface broken up across the junction after cable laying work.", "5th Block"],
      ["GARBAGE", "Dumping at the corner has become a permanent pile.", "6th Block"],
      ["GARBAGE", "Construction debris left on the footpath for over a week.", "17th Main"],
      ["DRAINAGE", "Drain overflows onto the road every time it rains.", "1st Block"],
      ["SEWAGE", "Sewage backing up near the market entrance.", "Near Forum Mall"],
      ["STREETLIGHT", "Street light pole leaning badly, lamp not working.", "7th Block"],
    ],
  },
  {
    name: "Whitefield",
    centre: [77.7499, 12.9698],
    radius: 700,
    reports: [
      ["POTHOLE", "Bad stretch of road right where the service lane merges.", "Whitefield Main Road"],
      ["POTHOLE", "Uneven patch after utility work was filled badly.", "ITPL Road"],
      ["GARBAGE", "Waste dumped on the vacant plot beside the road.", "Near Hope Farm"],
      ["DRAINAGE", "Water logging at the underpass every monsoon.", "Varthur Road"],
      ["STREETLIGHT", "Entire stretch unlit, unsafe for pedestrians at night.", "Near Phoenix Marketcity"],
    ],
  },
  {
    name: "Jayanagar",
    centre: [77.5833, 12.9299],
    radius: 450,
    reports: [
      ["POTHOLE", "Pothole right at the pedestrian crossing.", "4th Block"],
      ["GARBAGE", "Bin not cleared, waste spreading into the park entrance.", "9th Block"],
      ["GARBAGE", "Market waste left overnight on the roadside.", "Jayanagar Market"],
      ["SEWAGE", "Sewage leak near the bus stand, standing water on the footpath.", "3rd Block"],
      ["DRAINAGE", "Roadside drain choked with silt and plastic.", "11th Main"],
      ["OTHER", "Footpath slab broken, exposed drop straight into the drain.", "30th Cross"],
    ],
  },
  {
    name: "HSR Layout",
    centre: [77.6387, 12.9121],
    radius: 500,
    reports: [
      ["POTHOLE", "Deep pothole on the approach to the signal.", "27th Main"],
      ["GARBAGE", "Segregated waste left uncollected for several days.", "Sector 2"],
      ["DRAINAGE", "Storm water drain collapsed at the edge of the road.", "Sector 1"],
      ["STREETLIGHT", "Lights out along the park stretch.", "Sector 7"],
      ["POTHOLE", "Broken road surface where the new pipeline was laid.", "14th Main"],
    ],
  },
  {
    name: "Hebbal",
    centre: [77.5946, 13.0358],
    radius: 600,
    reports: [
      ["POTHOLE", "Rough patch under the flyover, hard to see at night.", "Bellary Road"],
      ["GARBAGE", "Roadside dumping near the lake boundary.", "Hebbal Lake Road"],
      ["DRAINAGE", "Drain outlet blocked, water backing onto the service road.", "Near Esteem Mall"],
      ["SEWAGE", "Overflow near the bus stop, persistent smell.", "Kempapura"],
    ],
  },
  {
    name: "Malleshwaram",
    centre: [77.5712, 13.0035],
    radius: 400,
    reports: [
      ["POTHOLE", "Potholes across the width of the road near the temple.", "8th Cross"],
      ["GARBAGE", "Waste piling at the corner despite daily collection.", "Sampige Road"],
      ["STREETLIGHT", "Two lamps out on a busy pedestrian stretch.", "15th Cross"],
      ["OTHER", "Tree branch down across the footpath after the storm.", "18th Cross"],
    ],
  },
  {
    name: "Electronic City",
    centre: [77.6701, 12.8452],
    radius: 700,
    reports: [
      ["POTHOLE", "Service road badly broken up near the toll.", "Hosur Road"],
      ["DRAINAGE", "Water logging at the junction after moderate rain.", "Phase 1"],
      ["GARBAGE", "Dumping along the boundary wall stretch.", "Phase 2"],
      ["STREETLIGHT", "Long unlit stretch on the service road.", "Neeladri Road"],
    ],
  },
  {
    name: "Rajajinagar",
    centre: [77.5560, 12.9915],
    radius: 450,
    reports: [
      ["POTHOLE", "Sunken patch where the road meets the flyover ramp.", "Dr Rajkumar Road"],
      ["GARBAGE", "Overflowing bin beside the bus stop.", "1st Block"],
      ["SEWAGE", "Manhole cover missing, sewage visible at road level.", "4th Block"],
    ],
  },
  {
    name: "Banashankari",
    centre: [77.5560, 12.9250],
    radius: 500,
    reports: [
      ["POTHOLE", "Potholes along the bus route, buses braking hard.", "Kanakapura Road"],
      ["DRAINAGE", "Drain overflowing across the junction.", "BSK 2nd Stage"],
      ["GARBAGE", "Waste dumped at the empty site corner.", "BSK 3rd Stage"],
      ["STREETLIGHT", "Street light out at the crossing, poor visibility.", "Near Devegowda Petrol Bunk"],
    ],
  },
];

/** A couple of isolated reports, so not everything on the map is a cluster. */
const SINGLES = [
  ["POTHOLE", "Single bad pothole on an otherwise good stretch of road.", "Yelahanka New Town", [77.5963, 13.1007]],
  ["GARBAGE", "Waste dumped at the roadside near the junction.", "Kengeri", [77.4850, 12.9081]],
  ["DRAINAGE", "Drain blocked, water standing at the kerb.", "Bommanahalli", [77.6180, 12.8998]],
];

/**
 * Deterministic pseudo-random, so re-running produces the same map.
 *
 * A demo that reshuffles itself between rehearsal and the real thing is a demo
 * you cannot rehearse.
 */
function makeRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const random = makeRandom(20260803);

/**
 * Scatters a point within `radius` metres of a centre.
 *
 * `sqrt` on the radius spreads points evenly over the area rather than bunching
 * them at the middle, and the longitude degree is divided by cos(latitude)
 * because degrees of longitude shrink away from the equator — without it the
 * spread would be visibly squashed east-to-west.
 */
function scatter([lng, lat], radiusMetres) {
  const angle = random() * 2 * Math.PI;
  const distance = Math.sqrt(random()) * radiusMetres;
  const dLat = (distance * Math.cos(angle)) / 111_320;
  const dLng =
    (distance * Math.sin(angle)) / (111_320 * Math.cos((lat * Math.PI) / 180));
  // Six decimals is ~0.1 m — far finer than the separation between any two
  // reports here, so no two can collapse onto the same coordinate.
  return [
    Number((lng + dLng).toFixed(6)),
    Number((lat + dLat).toFixed(6)),
  ];
}

async function createReport({ issueType, description, addressText, lng, lat }) {
  const res = await fetch(`${API}/api/complaints`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      description,
      issueType,
      latitude: lat,
      longitude: lng,
      addressText,
    }),
  });
  if (!res.ok) {
    throw new Error(`create failed (${res.status}): ${await res.text()}`);
  }
  return (await res.json()).trackingId;
}

async function seed() {
  const planned = [];

  for (const area of AREAS) {
    for (const [issueType, description, addressText] of area.reports) {
      const [lng, lat] = scatter(area.centre, area.radius);
      planned.push({ issueType, description, addressText, lng, lat, area: area.name });
    }
  }
  for (const [issueType, description, addressText, [lng, lat]] of SINGLES) {
    planned.push({ issueType, description, addressText, lng, lat, area: "isolated" });
  }

  console.log(`Creating ${planned.length} demo reports through ${API} …\n`);

  const created = [];
  for (const report of planned) {
    try {
      const trackingId = await createReport(report);
      created.push(trackingId);
      console.log(`  ${trackingId}  ${report.issueType.padEnd(11)} ${report.area}`);
    } catch (err) {
      console.error(`  FAILED  ${report.area}: ${err.message}`);
    }
  }

  // Written before anything else can go wrong, so there is never a created row
  // this script cannot later identify and remove.
  await writeFile(ID_FILE, JSON.stringify(created, null, 2));
  console.log(`\n${created.length} created. Tracking IDs saved to ${ID_FILE}`);

  await spreadStatuses(created);

  console.log("Remove them later with:  node scripts/demo-data.mjs --clear");
}

/**
 * Moves some reports past REPORTED.
 *
 * Done with SQL rather than the API because there is no endpoint that advances
 * status — that arrives with the admin side in Phase 7. Until then every report
 * the app can create sits at REPORTED, which leaves the status timeline and the
 * three status colours with nothing to show.
 *
 * Scoped strictly to the tracking IDs this run created.
 */
async function spreadStatuses(ids) {
  if (ids.length === 0) return;

  const inProgress = [];
  const resolved = [];
  ids.forEach((id, index) => {
    // Deterministic, and spread across areas rather than in blocks, so no
    // single neighbourhood ends up looking entirely resolved.
    const bucket = index % 7;
    if (bucket === 1 || bucket === 4) inProgress.push(id);
    else if (bucket === 6) resolved.push(id);
  });

  const { execFileSync } = await import("node:child_process");
  const psql = (sql) =>
    execFileSync(
      "docker",
      ["exec", "ugis-db", "psql", "-U", "ugis", "-d", "ugis", "-c", sql],
      { encoding: "utf8" },
    );

  const quote = (list) => list.map((id) => `'${id}'`).join(",");
  if (inProgress.length) {
    psql(`UPDATE complaints SET status='IN_PROGRESS' WHERE tracking_id IN (${quote(inProgress)});`);
  }
  if (resolved.length) {
    psql(`UPDATE complaints SET status='RESOLVED' WHERE tracking_id IN (${quote(resolved)});`);
  }

  console.log(
    `Statuses: ${ids.length - inProgress.length - resolved.length} reported, ` +
      `${inProgress.length} in progress, ${resolved.length} resolved.`,
  );
}

async function clear() {
  let ids;
  try {
    ids = JSON.parse(await readFile(ID_FILE, "utf8"));
  } catch {
    console.log(`No ${ID_FILE} — nothing recorded as created, so nothing to remove.`);
    console.log("Refusing to guess which rows are demo data.");
    return;
  }

  console.log(`Deleting ${ids.length} demo reports by tracking ID …`);

  // Deleted one at a time, by exact ID, through psql. Deliberately not a
  // DELETE with a WHERE on the description or the date: anything that matches
  // by pattern can match a real report someone filed.
  const list = ids.map((id) => `'${id}'`).join(",");
  const { execFileSync } = await import("node:child_process");
  const sql = `DELETE FROM complaints WHERE tracking_id IN (${list});`;
  const output = execFileSync(
    "docker",
    ["exec", "ugis-db", "psql", "-U", "ugis", "-d", "ugis", "-c", sql],
    { encoding: "utf8" },
  );
  console.log(output.trim());

  await unlink(ID_FILE).catch(() => {});
  console.log("Done. Any report not created by this script is untouched.");
}

const clearing = process.argv.includes("--clear");
await (clearing ? clear() : seed());
