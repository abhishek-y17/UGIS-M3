/**
 * Rich demo data for a review or walkthrough. NOT seed data.
 *
 *   node scripts/demo-data.mjs          # create
 *   node scripts/demo-data.mjs --clear  # remove exactly what it created
 *
 * This writes directly to Postgres through psql stdin so the demo can span many
 * fake users, historical timestamps, points, photos, and clustered reports.
 * Every user ID and complaint tracking ID it creates is recorded in
 * scripts/.demo-ids.json, and --clear deletes only those recorded rows.
 *
 * Target database:
 *   - default: the local docker-compose container (spotix-db).
 *   - DEMO_DATABASE_URL=postgresql://…  (or DATABASE_URL) to run against a
 *     hosted database, e.g. Supabase — append ?sslmode=require. Uses a host
 *     `psql` if present, otherwise the client inside the container.
 *
 * Demo photos are static assets under frontend/public/seed/ (committed, served
 * by the frontend at /seed/…). The seeder only references them; it copies
 * nothing and needs no backend disk or object store.
 */

import { readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

import { describeTarget, psql, psqlValues } from "./db.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const ID_FILE = join(HERE, ".demo-ids.json");

// Demo photos are static assets served by the frontend from /seed/... — they
// are committed under frontend/public/seed/ and need no backend disk or object
// store. Real user-submitted photos still go through PhotoStorage (/uploads).
const PUBLIC_SEED_DIR = join(ROOT, "frontend", "public", "seed");

// Issue type -> subfolder under frontend/public/seed (also the URL path
// segment). OTHER has no images of its own and reuses the footpath set.
const PHOTO_DIRS = {
  POTHOLE: "pothole",
  GARBAGE: "garbage",
  DRAINAGE: "drainage",
  FOOTPATH: "footpath",
  SEWAGE: "sewage",
  OTHER: "footpath",
};

const TRACKING_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const TOTAL_REPORTS = 300;
const ISSUE_TYPES = ["POTHOLE", "GARBAGE", "DRAINAGE", "FOOTPATH", "SEWAGE", "OTHER"];

const GENERAL_COUNTS = {
  POTHOLE: 74,
  GARBAGE: 30,
  DRAINAGE: 30,
  FOOTPATH: 27,
  SEWAGE: 24,
  OTHER: 15,
};

const POINTS = {
  REPORT_SUBMITTED: 10,
  ISSUE_RESOLVED: 30,
  OWN_REPORT_RESOLVED: 5,
};

const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

const NAMES = [
  "Aarav Rao", "Aditi Sharma", "Aditya Menon", "Aisha Khan", "Akash Reddy",
  "Ananya Iyer", "Anika Nair", "Arjun Shetty", "Bhavana Gowda", "Chirag Jain",
  "Deepa Krishnan", "Dev Mehta", "Diya Kulkarni", "Farhan Ahmed", "Gauri Rao",
  "Harish Bhat", "Ira Kapoor", "Ishaan Das", "Karthik Prasad", "Kavya Hegde",
  "Lakshmi Narayan", "Meera Joshi", "Mihir Shah", "Nandini Pai", "Neha Sood",
  "Nikhil Verma", "Pooja Ramesh", "Pranav Murthy", "Priya Thomas", "Rahul Nair",
  "Rhea Dsouza", "Rohan Gupta", "Sahana Rao", "Samir Bedi", "Sanjana Naik",
  "Siddharth Jain", "Sneha Patil", "Suhas Kini", "Tanvi Agarwal", "Tejas Rao",
  "Uma Menon", "Varun Bhat", "Vidya Shenoy", "Vikram Rao", "Yamini Reddy",
  "Zoya Khan", "Anil Kumar", "Divya Nambiar", "Nisha Shetty", "Suresh Gowda",
];

const AREAS = [
  { name: "Indiranagar", centre: [77.6408, 12.9784], radius: 520, roads: ["100 Feet Road", "CMH Road", "12th Main", "Defence Colony", "80 Feet Road"] },
  { name: "Koramangala", centre: [77.6245, 12.9352], radius: 580, roads: ["80 Feet Road", "5th Block", "6th Block", "17th Main", "Near Forum South Bengaluru"] },
  { name: "Whitefield", centre: [77.7499, 12.9698], radius: 760, roads: ["Whitefield Main Road", "ITPL Road", "Hope Farm", "Varthur Road", "Kadugodi"] },
  { name: "Jayanagar", centre: [77.5833, 12.9299], radius: 500, roads: ["4th Block", "9th Block", "Jayanagar Market", "30th Cross", "11th Main"] },
  { name: "HSR Layout", centre: [77.6387, 12.9121], radius: 560, roads: ["27th Main", "Sector 2", "Sector 1", "14th Main", "Agara Road"] },
  { name: "Hebbal", centre: [77.5946, 13.0358], radius: 680, roads: ["Bellary Road", "Hebbal Lake Road", "Kempapura", "Near Esteem Mall", "Service Road"] },
  { name: "Malleshwaram", centre: [77.5712, 13.0035], radius: 460, roads: ["8th Cross", "Sampige Road", "15th Cross", "18th Cross", "Margosa Road"] },
  { name: "Electronic City", centre: [77.6701, 12.8452], radius: 760, roads: ["Hosur Road", "Phase 1", "Phase 2", "Neeladri Road", "Wipro Gate"] },
  { name: "Rajajinagar", centre: [77.5560, 12.9915], radius: 520, roads: ["Dr Rajkumar Road", "1st Block", "4th Block", "West of Chord Road", "Navrang Junction"] },
  { name: "Banashankari", centre: [77.5560, 12.9250], radius: 560, roads: ["Kanakapura Road", "BSK 2nd Stage", "BSK 3rd Stage", "Devegowda Petrol Bunk", "Kathriguppe"] },
  { name: "BTM Layout", centre: [77.6101, 12.9166], radius: 520, roads: ["16th Main", "2nd Stage", "Udupi Garden", "Tavarekere Main Road", "Madiwala Lake Road"] },
  { name: "Marathahalli", centre: [77.6974, 12.9569], radius: 650, roads: ["Outer Ring Road", "Marathahalli Bridge", "Kundalahalli Gate", "AECS Layout", "Doddanekundi"] },
  { name: "Yelahanka", centre: [77.5963, 13.1007], radius: 720, roads: ["New Town", "Doddaballapur Road", "NES Office Road", "Judicial Layout", "Attur Layout"] },
  { name: "Kengeri", centre: [77.4850, 12.9081], radius: 680, roads: ["Mysuru Road", "Kengeri Satellite Town", "Kommaghatta Road", "Railway Station Road", "Ullal Main Road"] },
  { name: "Basavanagudi", centre: [77.5738, 12.9437], radius: 460, roads: ["Gandhi Bazaar", "DVG Road", "Bull Temple Road", "South End Circle", "Ramakrishna Ashram Road"] },
  { name: "Yeshwanthpur", centre: [77.5409, 13.0250], radius: 560, roads: ["Tumakuru Road", "Market Road", "Goraguntepalya", "Railway Station Road", "Mathikere Main Road"] },
];

const HOTSPOTS = [
  { issueType: "GARBAGE", count: 14, radius: 70, centre: [77.6412, 12.9789], area: "Indiranagar", spot: "12th Main service corner" },
  { issueType: "GARBAGE", count: 13, radius: 75, centre: [77.6240, 12.9348], area: "Koramangala", spot: "6th Block market lane" },
  { issueType: "GARBAGE", count: 12, radius: 80, centre: [77.5837, 12.9304], area: "Jayanagar", spot: "Jayanagar Market back gate" },
  { issueType: "GARBAGE", count: 10, radius: 80, centre: [77.6383, 12.9128], area: "HSR Layout", spot: "Sector 2 park edge" },
  { issueType: "GARBAGE", count: 11, radius: 85, centre: [77.7491, 12.9704], area: "Whitefield", spot: "Hope Farm vacant plot" },
  { issueType: "POTHOLE", count: 12, radius: 85, centre: [77.6402, 12.9776], area: "Indiranagar", spot: "CMH Road metro stretch" },
  { issueType: "POTHOLE", count: 10, radius: 80, centre: [77.6251, 12.9360], area: "Koramangala", spot: "80 Feet Road bus stop" },
  { issueType: "POTHOLE", count: 9, radius: 85, centre: [77.6708, 12.8457], area: "Electronic City", spot: "Hosur Road service lane" },
  { issueType: "POTHOLE", count: 9, radius: 90, centre: [77.5570, 12.9257], area: "Banashankari", spot: "Kanakapura Road signal" },
];

const DESCRIPTIONS = {
  POTHOLE: [
    "Deep pothole in the left lane; two-wheelers are swerving into traffic.",
    "Road surface has broken into multiple craters after the last rain.",
    "Pothole at the junction is slowing buses and autos through peak hours.",
    "Freshly filled utility trench has sunk and opened into a sharp dip.",
    "Wide pothole near the crossing is hard to see after dark.",
  ],
  GARBAGE: [
    "Garbage pile has grown through the week and is spilling onto the footpath.",
    "Overflowing waste is being scattered across the road by vehicles.",
    "Corner has turned into a regular dumping spot and needs a fixed collection point.",
    "Mixed waste has been left beside the wall for several days.",
    "Market waste is blocking the walking path and attracting flies.",
  ],
  DRAINAGE: [
    "Storm drain is choked with silt and plastic; water stands after light rain.",
    "Drain cover is blocked and runoff is flowing back onto the road.",
    "Waterlogging at the kerb is forcing pedestrians into traffic.",
    "Open drain edge has collapsed and needs inspection before the next rain.",
  ],
  FOOTPATH: [
    "Footpath slab is broken and pedestrians are stepping into traffic.",
    "Uneven footpath has a raised edge that is tripping people near the junction.",
    "Footpath is blocked by debris and forces wheelchair users onto the road.",
    "Missing paving stones have opened a gap along the walking stretch.",
  ],
  SEWAGE: [
    "Manhole is overflowing onto the road with a strong smell through the day.",
    "Sewage water is backing up near the footpath and flowing toward shops.",
    "Broken chamber cover with sewage visible at road level.",
    "Persistent sewage leak near the junction needs line inspection.",
  ],
  OTHER: [
    "Footpath slab is broken and exposes a drop into the drain.",
    "Road sign is bent and blocking part of the pedestrian path.",
    "Tree branch is down across the footpath after the storm.",
    "Loose cable is hanging low over the walking path.",
  ],
};

function makeRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const random = makeRandom(20260825);

function scatter([lng, lat], radiusMetres) {
  const angle = random() * 2 * Math.PI;
  const distance = Math.sqrt(random()) * radiusMetres;
  const dLat = (distance * Math.cos(angle)) / 111_320;
  const dLng =
    (distance * Math.sin(angle)) / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [
    Number((lng + dLng).toFixed(6)),
    Number((lat + dLat).toFixed(6)),
  ];
}

function pick(list) {
  return list[Math.floor(random() * list.length)];
}

function isoDaysAgo(maxDays, recentPower = 1) {
  const ageMs = random() ** recentPower * maxDays * 24 * 60 * 60 * 1000;
  return new Date(Date.now() - ageMs).toISOString();
}

function sqlString(value) {
  if (value === null || value === undefined) return "NULL";
  return `'${String(value).replaceAll("'", "''")}'`;
}

function sqlUuid(value) {
  return `${sqlString(value)}::uuid`;
}

function sqlEnum(value, type) {
  return `${sqlString(value)}::${type}`;
}

function sqlNumber(value) {
  if (!Number.isFinite(value)) throw new Error(`Invalid number ${value}`);
  return String(value);
}

function chunk(list, size) {
  const chunks = [];
  for (let i = 0; i < list.length; i += size) chunks.push(list.slice(i, i + size));
  return chunks;
}

function trackingId(existing) {
  while (true) {
    let code = "BLR-";
    for (let i = 0; i < 6; i++) {
      code += TRACKING_ALPHABET[Math.floor(random() * TRACKING_ALPHABET.length)];
    }
    if (!existing.has(code)) {
      existing.add(code);
      return code;
    }
  }
}

function weightedUser(users, field) {
  const total = users.reduce((sum, user) => sum + user[field], 0);
  let target = random() * total;
  for (const user of users) {
    target -= user[field];
    if (target <= 0) return user;
  }
  return users[users.length - 1];
}

function makeUsers() {
  return NAMES.map((name, index) => ({
    id: randomUUID(),
    name,
    supabaseUid: randomUUID(),
    email: `demo+${String(index + 1).padStart(2, "0")}@spotix.local`,
    username: demoUsername(name, index),
    role: "USER",
    createdAt: isoDaysAgo(90, 1),
    reportWeight: index < 5 ? 18 : index < 12 ? 5 : 1,
    cleanupWeight: index < 5 ? 30 : index < 12 ? 5 : 1,
  }));
}

function demoUsername(name, index) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `${base || "demo"}_${String(index + 1).padStart(2, "0")}`.slice(0, 24);
}

function makeStatus({ hotspot = false } = {}) {
  const roll = random();
  if (hotspot) {
    if (roll < 0.72) return "REPORTED";
    if (roll < 0.95) return "IN_PROGRESS";
    return "RESOLVED";
  }
  if (roll < 0.6) return "REPORTED";
  if (roll < 0.85) return "IN_PROGRESS";
  return "RESOLVED";
}

function makeComplaint({ issueType, area, spot, centre, radius, users, trackingIds, hotspot = false }) {
  const [lng, lat] = scatter(centre, radius);
  const reporter = weightedUser(users, "reportWeight");
  const createdAt = isoDaysAgo(60, 1.8);
  return {
    id: randomUUID(),
    trackingId: trackingId(trackingIds),
    userId: reporter.id,
    issueType,
    status: makeStatus({ hotspot }),
    lng,
    lat,
    addressText: `${spot}, ${area}`,
    description: pick(DESCRIPTIONS[issueType]),
    createdAt,
    updatedAt: createdAt,
    photoUrl: null,
  };
}

/**
 * Coordinates and ward assignment are the ONLY things this function touches.
 * Everything the reports already carry (status, reporter, timestamps, tracking
 * codes, descriptions, photos, points) was decided by makeComplaint/makePoints
 * off the shared `random()` stream and is left untouched — this runs afterwards
 * on its own independent RNG so it cannot perturb any of that.
 *
 * Instead of scattering points around a handful of hardcoded centres (which
 * produced visible lattice lines), every report is placed at a random interior
 * point of a real ward polygon via PostGIS ST_GeneratePoints. Because the point
 * comes from inside ward w, ward_id is set to w.id directly — no separate
 * ST_Contains lookup that could miss on an edge.
 *
 * Density is weighted so a minority of wards are busy and the rest are quiet,
 * and ~5 tight garbage clusters are placed deliberately so the Outcomes /
 * DBSCAN hotspot feature (and its bin recommendation) still fires.
 */
const CLUSTER_COUNT = 5;
const CLUSTER_SIZE = 5;
const CLUSTER_RADIUS_M = 45;

function assignWardPlacements(reports) {
  const wardIds = psqlValues("SELECT id FROM wards ORDER BY ward_name, source_id;")
    .trim()
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (wardIds.length === 0) {
    throw new Error("No ward polygons loaded. Run node scripts/load-wards.mjs first.");
  }

  const placeRandom = makeRandom(20260826);
  const seedInt = () => 1 + Math.floor(placeRandom() * 1_000_000_000);

  // A minority of wards carry most of the volume; the rest stay sparse.
  const weights = wardIds.map(() => {
    const roll = placeRandom();
    if (roll < 0.08) return 9;
    if (roll < 0.3) return 3;
    return 1;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const pickWardIndex = () => {
    let target = placeRandom() * totalWeight;
    for (let i = 0; i < wardIds.length; i++) {
      target -= weights[i];
      if (target <= 0) return i;
    }
    return wardIds.length - 1;
  };

  // Deliberate garbage clusters live in busy wards.
  const busy = wardIds.map((_, i) => i).filter((i) => weights[i] >= 9);
  const clusterWardIndex = [];
  while (clusterWardIndex.length < CLUSTER_COUNT) {
    const candidate =
      busy.length >= CLUSTER_COUNT
        ? busy[Math.floor(placeRandom() * busy.length)]
        : pickWardIndex();
    if (!clusterWardIndex.includes(candidate)) clusterWardIndex.push(candidate);
  }
  const clusterSeeds = Array.from({ length: CLUSTER_COUNT }, () => seedInt());

  // The first CLUSTER_COUNT * CLUSTER_SIZE garbage reports (in array order, which
  // is the garbage hotspot reports) become the tight clusters.
  const garbage = reports.filter((report) => report.issueType === "GARBAGE");
  garbage.slice(0, CLUSTER_COUNT * CLUSTER_SIZE).forEach((report, k) => {
    report.cluster = Math.floor(k / CLUSTER_SIZE);
  });

  for (const report of reports) {
    if (report.cluster === undefined) {
      report.wardId = wardIds[pickWardIndex()];
    } else {
      report.wardId = wardIds[clusterWardIndex[report.cluster]];
    }
    report.placeSeed = seedInt();
  }

  const planRows = reports.map((report, i) => {
    const clusterKey = report.cluster === undefined ? "NULL" : String(report.cluster);
    const baseSeed =
      report.cluster === undefined ? "NULL" : String(clusterSeeds[report.cluster]);
    return `(${i}, ${sqlUuid(report.wardId)}, ${report.placeSeed}::int, ${clusterKey}::int, ${baseSeed}::int)`;
  });

  const query = `
WITH plan(idx, ward_id, seed, cluster_key, cbase_seed) AS (
  VALUES
${planRows.join(",\n")}
),
cbase AS (
  SELECT DISTINCT ON (p.cluster_key) p.cluster_key,
         (ST_Dump(ST_GeneratePoints(w.boundary, 1, p.cbase_seed))).geom AS pt
  FROM plan p
  JOIN wards w ON w.id = p.ward_id
  WHERE p.cluster_key IS NOT NULL
  ORDER BY p.cluster_key
),
src AS (
  SELECT p.idx, p.seed,
    CASE
      WHEN p.cluster_key IS NULL THEN w.boundary
      WHEN ST_Area(ST_Intersection(w.boundary,
           ST_Buffer(cb.pt::geography, ${CLUSTER_RADIUS_M})::geometry)) > 0
        THEN ST_Intersection(w.boundary,
             ST_Buffer(cb.pt::geography, ${CLUSTER_RADIUS_M})::geometry)
      ELSE w.boundary
    END AS area_geom
  FROM plan p
  JOIN wards w ON w.id = p.ward_id
  LEFT JOIN cbase cb ON cb.cluster_key = p.cluster_key
),
poly AS (
  SELECT idx, seed,
         ST_CollectionExtract(ST_MakeValid(area_geom), 3) AS g
  FROM src
),
placed AS (
  SELECT p.idx,
         COALESCE(gp.geom, ST_PointOnSurface(p.g)) AS geom
  FROM poly p
  LEFT JOIN LATERAL (
    SELECT (ST_Dump(ST_GeneratePoints(p.g, 1, p.seed))).geom AS geom
  ) gp ON true
)
SELECT idx, ST_X(geom), ST_Y(geom) FROM placed ORDER BY idx;
`;

  const coords = new Map();
  for (const line of psqlValues(query).trim().split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [idx, x, y] = trimmed.split(",");
    coords.set(Number(idx), [Number(x), Number(y)]);
  }
  if (coords.size !== reports.length) {
    throw new Error(`Placement returned ${coords.size} points for ${reports.length} reports.`);
  }

  reports.forEach((report, i) => {
    const [lng, lat] = coords.get(i);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
      throw new Error(`Placement produced a non-finite point for report ${i}.`);
    }
    report.lng = Number(lng.toFixed(6));
    report.lat = Number(lat.toFixed(6));
  });
}

function makeReports(users) {
  const trackingIds = new Set();
  const reports = [];

  for (const hotspot of HOTSPOTS) {
    for (let i = 0; i < hotspot.count; i++) {
      reports.push(makeComplaint({ ...hotspot, users, trackingIds, hotspot: true }));
    }
  }

  for (const issueType of ISSUE_TYPES) {
    for (let i = 0; i < GENERAL_COUNTS[issueType]; i++) {
      const area = pick(AREAS);
      reports.push(
        makeComplaint({
          issueType,
          area: area.name,
          spot: pick(area.roads),
          centre: area.centre,
          radius: area.radius,
          users,
          trackingIds,
        }),
      );
    }
  }

  if (reports.length !== TOTAL_REPORTS) {
    throw new Error(`Expected ${TOTAL_REPORTS} reports, planned ${reports.length}`);
  }

  return reports.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function makePoints(users, reports) {
  const rows = [];
  for (const report of reports) {
    rows.push({
      userId: report.userId,
      actionType: "REPORT_SUBMITTED",
      points: POINTS.REPORT_SUBMITTED,
      complaintId: report.id,
      createdAt: report.createdAt,
      note: `Submitted demo report ${report.trackingId}`,
    });

    if (report.status === "RESOLVED") {
      const resolvedAt = new Date(
        new Date(report.createdAt).getTime() + (1 + random() * 10) * 24 * 60 * 60 * 1000,
      ).toISOString();
      rows.push({
        userId: report.userId,
        actionType: "OWN_REPORT_RESOLVED",
        points: POINTS.OWN_REPORT_RESOLVED,
        complaintId: report.id,
        createdAt: resolvedAt,
        note: `Own demo report resolved ${report.trackingId}`,
      });
      rows.push({
        userId: weightedUser(users, "cleanupWeight").id,
        actionType: "ISSUE_RESOLVED",
        points: POINTS.ISSUE_RESOLVED,
        complaintId: report.id,
        createdAt: resolvedAt,
        note: `Resolved demo issue ${report.trackingId}`,
      });
    }
  }
  return rows;
}

async function preparePhotos() {
  // No copying: the images already live under frontend/public/seed/ and are
  // served as static assets. This just maps each issue type to the public URLs
  // of the files present.
  const byIssue = Object.fromEntries(ISSUE_TYPES.map((issue) => [issue, []]));

  for (const issueType of ISSUE_TYPES) {
    const dirName = PHOTO_DIRS[issueType];
    let entries = [];
    try {
      entries = await readdir(join(PUBLIC_SEED_DIR, dirName), { withFileTypes: true });
    } catch {
      // Reported as a hard error by attachPhotos if this leaves the list empty.
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      if (!PHOTO_EXTENSIONS.has(extname(entry.name).toLowerCase())) continue;
      byIssue[issueType].push(`/seed/${dirName}/${entry.name}`);
    }
    byIssue[issueType].sort();
  }

  return byIssue;
}

function attachPhotos(reports, photosByIssue) {
  // Every report gets a photo. A report without one cannot be inserted — the
  // create endpoint requires it and V12__complaints_require_photo.sql enforces
  // it in the database — so the seeder must not produce one either. If an issue
  // type has no source images, that is a setup error, not something to skip
  // past: fail loudly rather than silently emit a non-compliant row.
  const missing = ISSUE_TYPES.filter((issue) => (photosByIssue[issue] ?? []).length === 0);
  if (missing.length > 0) {
    throw new Error(
      `No seed photos found for: ${missing.join(", ")}. ` +
        `Add images under frontend/public/seed/<${missing.map((m) => PHOTO_DIRS[m]).join("|")}>/.`,
    );
  }

  const nextPhoto = Object.fromEntries(ISSUE_TYPES.map((issue) => [issue, 0]));
  for (const report of reports) {
    random(); // was chance(0.65); kept so the RNG stream stays aligned with makePoints
    const choices = photosByIssue[report.issueType];
    report.photoUrl = choices[nextPhoto[report.issueType] % choices.length];
    nextPhoto[report.issueType] += 1;
  }
}

function userRows(users) {
  return users.map((user) => `(
    ${sqlUuid(user.id)},
    ${sqlString(user.name)},
    ${sqlString(user.createdAt)}::timestamptz,
    ${sqlUuid(user.supabaseUid)},
    ${sqlString(user.email)},
    ${sqlString(user.username)},
    ${sqlString(user.username.toLowerCase())},
    ${sqlEnum(user.role, "user_role")}
  )`);
}

function complaintRows(reports) {
  return reports.map((report) => {
    const point = `ST_SetSRID(ST_MakePoint(${sqlNumber(report.lng)}, ${sqlNumber(report.lat)}), 4326)`;
    return `(
      ${sqlUuid(report.id)},
      ${sqlString(report.trackingId)},
      ${sqlUuid(report.userId)},
      ${sqlString(report.description)},
      ${sqlEnum(report.issueType, "issue_type")},
      ${sqlEnum(report.status, "complaint_status")},
      ${point},
      ${sqlString(report.addressText)},
      ${sqlString(report.createdAt)}::timestamptz,
      ${sqlString(report.updatedAt)}::timestamptz,
      ${sqlUuid(report.wardId)},
      ${sqlEnum("MATCHED", "ward_match")}
    )`;
  });
}

function photoRows(reports) {
  return reports
    .filter((report) => report.photoUrl)
    .map((report) => `(
      ${sqlUuid(report.id)},
      ${sqlString(report.photoUrl)},
      ${sqlString(report.createdAt)}::timestamptz
    )`);
}

function pointRows(points) {
  return points.map((row) => `(
    ${sqlUuid(row.userId)},
    ${sqlEnum(row.actionType, "points_action")},
    ${sqlNumber(row.points)},
    ${sqlUuid(row.complaintId)},
    ${sqlString(row.createdAt)}::timestamptz,
    ${sqlString(row.note)}
  )`);
}

function seedSql(users, reports, points) {
  const statements = ["\\set ON_ERROR_STOP on", "BEGIN;"];

  for (const rows of chunk(userRows(users), 100)) {
    statements.push(`
INSERT INTO users (id, name, created_at, supabase_uid, email, username, username_normalized, role)
VALUES
${rows.join(",\n")};
`);
  }

  for (const rows of chunk(complaintRows(reports), 75)) {
    statements.push(`
INSERT INTO complaints (
  id, tracking_id, user_id, description, issue_type, status,
  location, address_text, created_at, updated_at, ward_id, ward_match
)
VALUES
${rows.join(",\n")};
`);
  }

  const photos = photoRows(reports);
  for (const rows of chunk(photos, 120)) {
    statements.push(`
INSERT INTO complaint_photos (complaint_id, photo_url, created_at)
VALUES
${rows.join(",\n")};
`);
  }

  for (const rows of chunk(pointRows(points), 150)) {
    statements.push(`
INSERT INTO points_ledger (
  user_id, action_type, points, related_complaint_id, created_at, note
)
VALUES
${rows.join(",\n")};
`);
  }

  statements.push("COMMIT;");
  return statements.join("\n");
}

function clearSql(ids) {
  const users = ids.users ?? [];
  const complaints = ids.complaints ?? [];
  const statements = ["\\set ON_ERROR_STOP on", "BEGIN;"];

  if (complaints.length > 0) {
    statements.push(`
CREATE TEMP TABLE demo_complaints (tracking_id text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO demo_complaints (tracking_id)
VALUES
${complaints.map((id) => `(${sqlString(id)})`).join(",\n")};
DELETE FROM complaints
WHERE tracking_id IN (SELECT tracking_id FROM demo_complaints);
`);
  }

  if (users.length > 0) {
    statements.push(`
CREATE TEMP TABLE demo_users (id uuid PRIMARY KEY) ON COMMIT DROP;
INSERT INTO demo_users (id)
VALUES
${users.map((id) => `(${sqlUuid(id)})`).join(",\n")};
DELETE FROM users
WHERE id IN (SELECT id FROM demo_users);
`);
  }

  statements.push("COMMIT;");
  return statements.join("\n");
}

async function seed() {
  try {
    await readFile(ID_FILE, "utf8");
    throw new Error(`${ID_FILE} already exists. Run node scripts/demo-data.mjs --clear first.`);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }

  console.log(`Seeding → ${describeTarget()}`);

  const users = makeUsers();
  const reports = makeReports(users);
  const photosByIssue = await preparePhotos();
  attachPhotos(reports, photosByIssue);
  const points = makePoints(users, reports);

  // Coordinates + ward assignment only — must run after every random()-driven
  // decision above so it cannot shift the RNG stream.
  assignWardPlacements(reports);

  const state = {
    users: users.map((user) => user.id),
    complaints: reports.map((report) => report.trackingId),
  };

  await writeFile(ID_FILE, JSON.stringify(state, null, 2));

  try {
    const output = psql(seedSql(users, reports, points));
    console.log(output.trim());
  } catch (err) {
    console.error("Seed failed. Recorded IDs were kept so --clear can remove any partial rows.");
    throw err;
  }

  const photoCount = reports.filter((report) => report.photoUrl).length;
  const resolvedCount = reports.filter((report) => report.status === "RESOLVED").length;
  console.log(`Created ${users.length} users, ${reports.length} reports, ${photoCount} photos, ${points.length} point rows.`);
  console.log(`Resolved reports: ${resolvedCount}. Remove demo data with: node scripts/demo-data.mjs --clear`);
}

async function clear() {
  let ids;
  try {
    const parsed = JSON.parse(await readFile(ID_FILE, "utf8"));
    ids = Array.isArray(parsed)
      ? { users: [], complaints: parsed }
      : { users: parsed.users ?? [], complaints: parsed.complaints ?? [] };
  } catch {
    console.log(`No ${ID_FILE}; nothing recorded as created, so nothing to remove.`);
    console.log("Refusing to guess which rows are demo data.");
    return;
  }

  console.log(`Clearing → ${describeTarget()}`);
  const output = psql(clearSql(ids));
  console.log(output.trim());

  // Demo photos are committed static assets under frontend/public/seed/ —
  // nothing to delete here; --clear only removes the rows it recorded.
  await unlink(ID_FILE).catch(() => {});
  console.log(`Removed ${ids.complaints.length} recorded complaints and ${ids.users.length} recorded users.`);
}

await (process.argv.includes("--clear") ? clear() : seed());
