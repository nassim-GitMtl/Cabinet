ALTER TABLE "memberships" ADD COLUMN "agenda_color" text DEFAULT 'forest' NOT NULL;--> statement-breakpoint
WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY organization_id ORDER BY lower(display_name), id) AS position
  FROM memberships
  WHERE is_provider = true
)
UPDATE memberships AS membership
SET agenda_color = (ARRAY['forest','ocean','sky','amber','rose','violet','teal','slate'])[((ranked.position - 1) % 8) + 1]
FROM ranked
WHERE ranked.id = membership.id;--> statement-breakpoint
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_agenda_color_ck" CHECK ("memberships"."agenda_color" in ('forest','ocean','sky','amber','rose','violet','teal','slate'));
