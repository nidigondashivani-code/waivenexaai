CREATE TABLE "DisplayPricing" ("id" INTEGER PRIMARY KEY, "version" INTEGER NOT NULL DEFAULT 0, "settings" JSONB NOT NULL);
INSERT INTO "DisplayPricing" ("id","settings") VALUES (1,'{"enabled":["INR","USD","EUR","GBP","AED","CAD","AUD","SGD","JPY","SAR"],"base":"INR","prices":{}}');
ALTER TABLE "DisplayPricing" ENABLE ROW LEVEL SECURITY;
