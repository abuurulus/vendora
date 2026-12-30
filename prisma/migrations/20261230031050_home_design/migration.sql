-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Banner" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "image" TEXT,
    "imageAfter" TEXT,
    "products" TEXT NOT NULL DEFAULT '',
    "href" TEXT NOT NULL DEFAULT '/',
    "cta" TEXT NOT NULL DEFAULT '',
    "placement" TEXT NOT NULL DEFAULT 'HOME_HERO',
    "tone" TEXT NOT NULL DEFAULT 'dark',
    "align" TEXT NOT NULL DEFAULT 'left',
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "startsAt" DATETIME,
    "endsAt" DATETIME
);
INSERT INTO "new_Banner" ("body", "cta", "endsAt", "href", "id", "image", "isActive", "placement", "position", "startsAt", "title") SELECT "body", "cta", "endsAt", "href", "id", "image", "isActive", "placement", "position", "startsAt", "title" FROM "Banner";
DROP TABLE "Banner";
ALTER TABLE "new_Banner" RENAME TO "Banner";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- The home page has new places for banners.
UPDATE "Banner" SET "placement" = 'HOME_TILE' WHERE "placement" IN ('HOME_MAIN', 'HOME_SIDE');
