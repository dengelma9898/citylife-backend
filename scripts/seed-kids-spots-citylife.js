/**
 * Seeds kids spot test data into the DEV project (citylife-fe75a) only.
 *
 * The entries are regular curated spots with a `kidsProfile` (see
 * CONSTITUTION.md, "Kuratierte Spots"). They are written directly to
 * Firestore, bypassing CuratedSpotsService on purpose:
 * - no NEW_KIDS_SPOT push notifications are triggered, and
 * - `kidsNotificationSentAt` is pre-set so later edits cannot trigger one.
 *
 * Safety:
 * - Aborts unless certificates/service_account.json belongs to citylife-fe75a.
 * - Default mode is a dry run. Pass --write to persist, --delete to remove
 *   all previously seeded entries (identified by createdByUserId marker).
 * - Idempotent: entries whose name already exists as seed data are skipped.
 *
 * Usage:
 *   node scripts/seed-kids-spots-citylife.js           # dry run
 *   node scripts/seed-kids-spots-citylife.js --write   # create entries
 *   node scripts/seed-kids-spots-citylife.js --delete  # remove seed entries
 */
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const path = require('node:path');

const EXPECTED_PROJECT_ID = 'citylife-fe75a';
const COLLECTION = 'curatedSpots';
const SEED_CREATED_BY = 'kids-spots-test-seed';
const NAME_PREFIX = 'TEST – ';

const TAGS = {
  diaper: 'DIAPER_CHANGING_FACILITY',
  stroller: 'STROLLER_FRIENDLY',
  nursing: 'NURSING_FRIENDLY',
  playArea: 'PLAY_AREA',
  childSeats: 'CHILD_SEATS',
  stepFree: 'STEP_FREE_ACCESS',
};

/** Builds one seed entry. `visible` entries are ACTIVE and receive images at write time. */
function buildSpot({
  name,
  description,
  address,
  locationType,
  toddlers,
  schoolKids,
  isFree,
  isBadWeatherTip,
  equipmentTags,
  websiteUrl = null,
  instagramUrl = null,
  adminRating = null,
  status = 'ACTIVE',
  hasImage = true,
}) {
  return {
    name: `${NAME_PREFIX}${name}`,
    descriptionMarkdown: description,
    address,
    kidsProfile: {
      locationType,
      suitableForToddlers: toddlers,
      suitableForSchoolKids: schoolKids,
      isFree,
      isBadWeatherTip,
      equipmentTags,
    },
    websiteUrl,
    instagramUrl,
    adminRating,
    status,
    hasImage,
  };
}

function buildAddress(street, houseNumber, postalCode, city, latitude, longitude) {
  return { street, houseNumber, postalCode, city, latitude, longitude };
}

const SPOTS = [
  buildSpot({
    name: 'Tiergarten Nürnberg',
    description:
      '## Tiergarten Nürnberg\n\nTestdatensatz: großer Zoo mit Indoor- und Outdoor-Bereichen, daher `BOTH`.\n\nFür beide Altersgruppen geeignet, Eintritt kostenpflichtig.',
    address: buildAddress('Am Tiergarten', '30', '90480', 'Nürnberg', 49.4469, 11.1449),
    locationType: 'BOTH',
    toddlers: true,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.diaper, TAGS.stroller, TAGS.stepFree],
    websiteUrl: 'https://tiergarten.nuernberg.de',
    adminRating: 5,
  }),
  buildSpot({
    name: 'PLAYMOBIL-FunPark Zirndorf',
    description:
      '## PLAYMOBIL-FunPark\n\nTestdatensatz: Indoor-Spielstadt und Außengelände (`BOTH`), als Schlechtwetter-Tipp markiert.\n\nFür beide Altersgruppen geeignet, Eintritt kostenpflichtig.',
    address: buildAddress('Brandstätterstraße', '2-10', '90513', 'Zirndorf', 49.447, 10.9358),
    locationType: 'BOTH',
    toddlers: true,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: true,
    equipmentTags: [TAGS.playArea, TAGS.childSeats, TAGS.diaper, TAGS.stroller],
    websiteUrl: 'https://www.playmobil-funpark.de',
    adminRating: 5,
  }),
  buildSpot({
    name: 'Langwasserbad Nürnberg',
    description:
      '## Langwasserbad\n\nTestdatensatz: Hallen- und Freibad (`BOTH`), Schlechtwetter-Tipp.\n\nFür beide Altersgruppen geeignet, Eintritt kostenpflichtig.',
    address: buildAddress('Breslauer Straße', '251', '90471', 'Nürnberg', 49.4021, 11.1352),
    locationType: 'BOTH',
    toddlers: true,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: true,
    equipmentTags: [TAGS.diaper, TAGS.childSeats, TAGS.stepFree],
    websiteUrl: 'https://www.nuernbergbad.de',
    adminRating: 4,
  }),
  buildSpot({
    name: 'Kristall Palm Beach Stein',
    description:
      '## Kristall Palm Beach\n\nTestdatensatz: Erlebnisbad mit Innen- und Außenbereich (`BOTH`), kein Schlechtwetter-Tipp (Kontrastfall).\n\nFür beide Altersgruppen geeignet, Eintritt kostenpflichtig.',
    address: buildAddress('Albertus-Magnus-Straße', '29', '90547', 'Stein', 49.4153, 11.0201),
    locationType: 'BOTH',
    toddlers: true,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.diaper, TAGS.stroller],
    websiteUrl: 'https://www.kristall-palm-beach.de',
    adminRating: 4,
  }),
  buildSpot({
    name: 'Westbad Nürnberg',
    description:
      '## Westbad\n\nTestdatensatz: Freibad mit Hallenbad-Anteil (`BOTH`).\n\nFür beide Altersgruppen geeignet, Eintritt kostenpflichtig.',
    address: buildAddress('Wiesentalstraße', '41', '90419', 'Nürnberg', 49.4641, 11.0452),
    locationType: 'BOTH',
    toddlers: true,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.diaper, TAGS.stepFree],
    websiteUrl: 'https://www.nuernbergbad.de',
    adminRating: 3,
  }),
  buildSpot({
    name: 'Erlebnispark Schloss Thurn',
    description:
      '## Erlebnispark Schloss Thurn\n\nTestdatensatz: Freizeitpark (`BOTH`), nur für Schulkinder markiert (Filter-Gegenprobe).\n\nEintritt kostenpflichtig, kein Schlechtwetter-Tipp.',
    address: buildAddress('Schloßplatz', '4', '91336', 'Heroldsbach', 49.6882, 11.0103),
    locationType: 'BOTH',
    toddlers: false,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.childSeats, TAGS.stroller],
    websiteUrl: 'https://www.schloss-thurn.de',
    adminRating: 4,
  }),
  buildSpot({
    name: 'Kindermuseum Nürnberg',
    description:
      '## Kindermuseum Nürnberg\n\nTestdatensatz: reines Indoor-Museum im Kachelbau, Schlechtwetter-Tipp.\n\nFür beide Altersgruppen geeignet, Eintritt kostenpflichtig.',
    address: buildAddress('Michael-Ende-Straße', '17', '90439', 'Nürnberg', 49.4385, 11.0395),
    locationType: 'INDOOR',
    toddlers: true,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: true,
    equipmentTags: [TAGS.playArea, TAGS.childSeats, TAGS.diaper],
    websiteUrl: 'https://www.kindermuseum-nuernberg.de',
    adminRating: 4,
  }),
  buildSpot({
    name: 'Kinderbibliothek Stadtbibliothek Nürnberg',
    description:
      '## Kinderbibliothek\n\nTestdatensatz: Indoor, kostenlos (Eintritt für alle frei) und Schlechtwetter-Tipp.\n\nFür beide Altersgruppen geeignet.',
    address: buildAddress('Gewerbemuseumsplatz', '4', '90403', 'Nürnberg', 49.4568, 11.0799),
    locationType: 'INDOOR',
    toddlers: true,
    schoolKids: true,
    isFree: true,
    isBadWeatherTip: true,
    equipmentTags: [TAGS.nursing, TAGS.diaper, TAGS.stroller, TAGS.stepFree],
    websiteUrl: 'https://www.nuernberg.de/internet/stadtbibliothek/',
    adminRating: 4,
  }),
  buildSpot({
    name: 'Turm der Sinne Nürnberg',
    description:
      '## Turm der Sinne\n\nTestdatensatz: Indoor-Mitmachmuseum, kein Schlechtwetter-Tipp (Kontrastfall).\n\nFür beide Altersgruppen geeignet, Eintritt kostenpflichtig.',
    address: buildAddress('Spittlertorgraben', '39', '90429', 'Nürnberg', 49.452, 11.0635),
    locationType: 'INDOOR',
    toddlers: true,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.stepFree],
    websiteUrl: 'https://www.turmdersinne.de',
  }),
  buildSpot({
    name: 'Germanisches Nationalmuseum (Familienbereich)',
    description:
      '## Germanisches Nationalmuseum\n\nTestdatensatz: Indoor, nur für Schulkinder markiert, Schlechtwetter-Tipp.\n\nEintritt kostenpflichtig.',
    address: buildAddress('Kartäusergasse', '1', '90402', 'Nürnberg', 49.4483, 11.0756),
    locationType: 'INDOOR',
    toddlers: false,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: true,
    equipmentTags: [TAGS.stepFree, TAGS.childSeats],
    websiteUrl: 'https://www.gnm.de',
    adminRating: 5,
  }),
  buildSpot({
    name: 'DB Museum – KinderBahnLand',
    description:
      '## DB Museum\n\nTestdatensatz: Indoor, nur für Schulkinder markiert, kein Schlechtwetter-Tipp (Kontrastfall).\n\nEintritt kostenpflichtig.',
    address: buildAddress('Lessingstraße', '6', '90443', 'Nürnberg', 49.4455, 11.0746),
    locationType: 'INDOOR',
    toddlers: false,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.stepFree, TAGS.playArea],
    websiteUrl: 'https://dbmuseum.de',
    adminRating: 4,
  }),
  buildSpot({
    name: 'Nicolaus-Copernicus-Planetarium Nürnberg',
    description:
      '## Planetarium Nürnberg\n\nTestdatensatz: Indoor, nur für Schulkinder markiert.\n\nEintritt kostenpflichtig, kein Schlechtwetter-Tipp.',
    address: buildAddress('Am Plärrer', '41', '90429', 'Nürnberg', 49.4487, 11.063),
    locationType: 'INDOOR',
    toddlers: false,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.stepFree],
    websiteUrl: 'https://www.planetarium-nuernberg.de',
    adminRating: 3,
  }),
  buildSpot({
    name: 'Kindercafé Spielraum Nürnberg',
    description:
      '## Kindercafé Spielraum\n\nTestdatensatz: Indoor, nur für Kleinkinder markiert. Als kostenlos geführt, weil der Eintritt frei ist (Konsum vor Ort zählt laut Definition nicht).\n\nSchlechtwetter-Tipp, nur Instagram statt Website (Anzeige-Priorität testen).',
    address: buildAddress('Königstraße', '12', '90402', 'Nürnberg', 49.449, 11.078),
    locationType: 'INDOOR',
    toddlers: true,
    schoolKids: false,
    isFree: true,
    isBadWeatherTip: true,
    equipmentTags: [TAGS.playArea, TAGS.childSeats, TAGS.nursing, TAGS.diaper],
    instagramUrl: 'https://www.instagram.com/',
    adminRating: 4,
  }),
  buildSpot({
    name: 'Spielplatz Wöhrder Wiese',
    description:
      '## Spielplatz Wöhrder Wiese\n\nTestdatensatz: Outdoor-Spielplatz, kostenlos, ohne Website.\n\nFür beide Altersgruppen geeignet.',
    address: buildAddress('Wöhrder Wiese', '1', '90402', 'Nürnberg', 49.4519, 11.0877),
    locationType: 'OUTDOOR',
    toddlers: true,
    schoolKids: true,
    isFree: true,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.stroller],
  }),
  buildSpot({
    name: 'Spielplatz Stadtpark Fürth',
    description:
      '## Spielplatz im Stadtpark Fürth\n\nTestdatensatz: Outdoor-Spielplatz, kostenlos, ohne Website und ohne Admin-Rating.\n\nFür beide Altersgruppen geeignet.',
    address: buildAddress('Nürnberger Straße', '15', '90762', 'Fürth', 49.4721, 10.9954),
    locationType: 'OUTDOOR',
    toddlers: true,
    schoolKids: true,
    isFree: true,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.stroller, TAGS.stepFree],
  }),
  buildSpot({
    name: 'Spielplatz Stadtpark Nürnberg (Kleinkindbereich)',
    description:
      '## Spielplatz Stadtpark Nürnberg\n\nTestdatensatz: Outdoor, nur für Kleinkinder markiert, kostenlos.\n\nOhne Website.',
    address: buildAddress('Bayreuther Straße', '2', '90409', 'Nürnberg', 49.4678, 11.0951),
    locationType: 'OUTDOOR',
    toddlers: true,
    schoolKids: false,
    isFree: true,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.stroller, TAGS.stepFree],
    adminRating: 3,
  }),
  buildSpot({
    name: 'Wasserspielplatz Wöhrder See',
    description:
      '## Wasserspielplatz Wöhrder See\n\nTestdatensatz: Outdoor, nur für Kleinkinder markiert, kostenlos – und trotzdem Schlechtwetter-Tipp (Siegel ist unabhängig von Indoor/Outdoor).\n\nOhne Website.',
    address: buildAddress('Wöhrder Seestraße', '1', '90482', 'Nürnberg', 49.4531, 11.1152),
    locationType: 'OUTDOOR',
    toddlers: true,
    schoolKids: false,
    isFree: true,
    isBadWeatherTip: true,
    equipmentTags: [TAGS.stroller],
  }),
  buildSpot({
    name: 'Spielplatz Rosenaupark',
    description:
      '## Spielplatz Rosenaupark\n\nTestdatensatz: Outdoor, nur für Kleinkinder markiert, kostenlos, ohne Ausstattungs-Tags (Leerer-Tags-Fall).\n\nOhne Website.',
    address: buildAddress('Rosenaupark', '1', '90429', 'Nürnberg', 49.4481, 11.0553),
    locationType: 'OUTDOOR',
    toddlers: true,
    schoolKids: false,
    isFree: true,
    isBadWeatherTip: false,
    equipmentTags: [],
  }),
  buildSpot({
    name: 'Spielplatz Marienbergpark',
    description:
      '## Spielplatz Marienbergpark\n\nTestdatensatz: Outdoor, nur für Schulkinder markiert, kostenlos, ohne Ausstattungs-Tags.\n\nOhne Website und ohne Admin-Rating.',
    address: buildAddress('Marienbergpark', '1', '90411', 'Nürnberg', 49.4842, 11.0884),
    locationType: 'OUTDOOR',
    toddlers: false,
    schoolKids: true,
    isFree: true,
    isBadWeatherTip: false,
    equipmentTags: [],
  }),
  buildSpot({
    name: 'Erfahrungsfeld zur Entfaltung der Sinne',
    description:
      '## Erfahrungsfeld der Sinne\n\nTestdatensatz: Outdoor, nur für Schulkinder markiert, Eintritt kostenpflichtig (Kontrast zu den kostenlosen Spielplätzen).\n\nKein Schlechtwetter-Tipp.',
    address: buildAddress('Johann-Soergel-Weg', '10', '90402', 'Nürnberg', 49.4525, 11.0912),
    locationType: 'OUTDOOR',
    toddlers: false,
    schoolKids: true,
    isFree: false,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.stepFree],
    websiteUrl: 'https://www.erfahrungsfeld.nuernberg.de',
    adminRating: 4,
  }),
  // Edge cases: intentionally NOT kids-visible (see CuratedSpotsService.isKidsVisible).
  buildSpot({
    name: 'Spielplatz Pegnitzgrund (Status-Test)',
    description:
      '## Edge Case: PENDING\n\nTestdatensatz: Kids-Profil und Foto vorhanden, aber Status `PENDING` – darf in `GET /curated-spots/kids` NICHT erscheinen.',
    address: buildAddress('Pegnitzgrund', '1', '90402', 'Nürnberg', 49.4551, 11.1023),
    locationType: 'OUTDOOR',
    toddlers: true,
    schoolKids: true,
    isFree: true,
    isBadWeatherTip: false,
    equipmentTags: [TAGS.stroller],
    status: 'PENDING',
    adminRating: 2,
  }),
  buildSpot({
    name: 'Kinderbereich Stadtbad Mitte (Foto-Test)',
    description:
      '## Edge Case: kein Foto\n\nTestdatensatz: Status `ACTIVE` und Kids-Profil vorhanden, aber ohne Foto – darf in `GET /curated-spots/kids` NICHT erscheinen.',
    address: buildAddress('Rathenauplatz', '3', '90489', 'Nürnberg', 49.4556, 11.0889),
    locationType: 'INDOOR',
    toddlers: true,
    schoolKids: false,
    isFree: false,
    isBadWeatherTip: true,
    equipmentTags: [TAGS.diaper, TAGS.childSeats],
    hasImage: false,
    adminRating: 2,
  }),
];

function assertSeedDataIsValid(spots) {
  const visible = spots.filter(spot => spot.status === 'ACTIVE' && spot.hasImage);
  if (visible.length !== 20)
    throw new Error(`Expected 20 kids-visible spots, got ${visible.length}`);
  if (spots.length !== 22) throw new Error(`Expected 22 spots in total, got ${spots.length}`);
  for (const spot of spots) {
    if (!spot.kidsProfile.suitableForToddlers && !spot.kidsProfile.suitableForSchoolKids) {
      throw new Error(`Spot without any age group: ${spot.name}`);
    }
    const tags = spot.kidsProfile.equipmentTags;
    if (new Set(tags).size !== tags.length) throw new Error(`Duplicate tags: ${spot.name}`);
  }
  const usedTags = new Set(visible.flatMap(spot => spot.kidsProfile.equipmentTags));
  for (const tag of Object.values(TAGS)) {
    if (!usedTags.has(tag)) throw new Error(`Equipment tag not covered by visible spots: ${tag}`);
  }
  for (const locationType of ['INDOOR', 'OUTDOOR', 'BOTH']) {
    if (!visible.some(spot => spot.kidsProfile.locationType === locationType)) {
      throw new Error(`Location type not covered: ${locationType}`);
    }
  }
  if (
    !visible.some(
      spot => spot.kidsProfile.suitableForToddlers && !spot.kidsProfile.suitableForSchoolKids,
    )
  )
    throw new Error('No toddler-only spot');
  if (
    !visible.some(
      spot => !spot.kidsProfile.suitableForToddlers && spot.kidsProfile.suitableForSchoolKids,
    )
  )
    throw new Error('No school-kid-only spot');
  if (
    !visible.some(spot => spot.kidsProfile.isFree) ||
    !visible.some(spot => !spot.kidsProfile.isFree)
  )
    throw new Error('isFree not covered both ways');
  if (
    !visible.some(
      spot => spot.kidsProfile.isBadWeatherTip && spot.kidsProfile.locationType === 'OUTDOOR',
    )
  )
    throw new Error('No outdoor bad-weather tip');
  if (!visible.some(spot => spot.websiteUrl) || !visible.some(spot => !spot.websiteUrl))
    throw new Error('websiteUrl not covered both ways');
  return visible;
}

function createFirestore() {
  const serviceAccountPath = path.join(__dirname, '..', 'certificates', 'service_account.json');
  const serviceAccount = require(serviceAccountPath);
  if (serviceAccount.project_id !== EXPECTED_PROJECT_ID) {
    throw new Error(
      `Refusing to run: service account project is "${serviceAccount.project_id}", expected "${EXPECTED_PROJECT_ID}" (DEV only)`,
    );
  }
  const app = initializeApp({
    credential: cert(serviceAccount),
    projectId: serviceAccount.project_id,
  });
  return getFirestore(app);
}

async function collectImagePool(db) {
  const snapshot = await db.collection(COLLECTION).get();
  const urls = new Set();
  for (const doc of snapshot.docs) {
    const imageUrls = doc.data().imageUrls;
    if (Array.isArray(imageUrls)) imageUrls.forEach(url => urls.add(String(url)));
  }
  return [...urls];
}

function toDocument(spot, imageUrls, now) {
  const { hasImage, ...rest } = spot;
  return {
    ...rest,
    nameLower: spot.name.trim().toLowerCase(),
    keywordIds: [],
    videoUrl: null,
    imageUrls,
    isDeleted: false,
    createdAt: now,
    updatedAt: now,
    createdByUserId: SEED_CREATED_BY,
    adminRatedAt: spot.adminRating !== null ? now : null,
    userRatingAverage: null,
    userRatingCount: 0,
    kidsNotificationSentAt: now,
  };
}

async function deleteSeedData(db) {
  const snapshot = await db
    .collection(COLLECTION)
    .where('createdByUserId', '==', SEED_CREATED_BY)
    .get();
  console.log(`Deleting ${snapshot.size} seeded documents from ${EXPECTED_PROJECT_ID}...`);
  for (const doc of snapshot.docs) await doc.ref.delete();
  console.log('Done.');
}

async function seed(db, shouldWrite) {
  const visible = assertSeedDataIsValid(SPOTS);
  console.log(
    `Seed plan: ${SPOTS.length} spots (${visible.length} kids-visible, 2 edge cases) for project ${EXPECTED_PROJECT_ID}`,
  );
  const imagePool = await collectImagePool(db);
  if (imagePool.length === 0) throw new Error('No existing imageUrls found to reuse');
  console.log(`Reusing image pool of ${imagePool.length} existing URLs`);
  const existing = await db
    .collection(COLLECTION)
    .where('createdByUserId', '==', SEED_CREATED_BY)
    .get();
  const existingNames = new Set(existing.docs.map(doc => String(doc.data().name ?? '')));
  const now = new Date().toISOString();
  let imageIndex = 0;
  let created = 0;
  for (const [index, spot] of SPOTS.entries()) {
    if (existingNames.has(spot.name)) {
      console.log(`SKIP (already exists): ${spot.name}`);
      continue;
    }
    const imageUrls = spot.hasImage
      ? [
          imagePool[imageIndex++ % imagePool.length],
          ...(index % 4 === 0 ? [imagePool[imageIndex++ % imagePool.length]] : []),
        ]
      : [];
    const document = toDocument(spot, [...new Set(imageUrls)], now);
    console.log(
      `${shouldWrite ? 'CREATE' : 'DRY-RUN'}: ${document.name} [${spot.kidsProfile.locationType}, status=${spot.status}, images=${document.imageUrls.length}]`,
    );
    if (shouldWrite) {
      await db.collection(COLLECTION).add(document);
      created++;
    }
  }
  console.log(
    shouldWrite
      ? `Created ${created} documents. No push notifications were sent (direct Firestore write, kidsNotificationSentAt pre-set).`
      : 'Dry run only. Re-run with --write to persist.',
  );
}

async function main() {
  const db = createFirestore();
  if (process.argv.includes('--delete')) return deleteSeedData(db);
  return seed(db, process.argv.includes('--write'));
}

main()
  .then(() => process.exit(0))
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
