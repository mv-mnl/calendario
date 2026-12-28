CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"calendar_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"location" text DEFAULT '' NOT NULL,
	"all_day" boolean NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"timezone" text,
	"start_date" date,
	"end_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "events_timing" CHECK (case when "events"."all_day"
        then num_nonnulls("events"."start_date", "events"."end_date") = 2
          and num_nonnulls("events"."starts_at", "events"."ends_at", "events"."timezone") = 0
          and "events"."end_date" > "events"."start_date"
        else num_nonnulls("events"."start_date", "events"."end_date") = 0
          and num_nonnulls("events"."starts_at", "events"."ends_at", "events"."timezone") = 3
          and "events"."ends_at" > "events"."starts_at"
        end)
);
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_calendar_id_calendars_id_fk" FOREIGN KEY ("calendar_id") REFERENCES "public"."calendars"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_calendar_id_starts_at_idx" ON "events" USING btree ("calendar_id","starts_at");--> statement-breakpoint
CREATE INDEX "events_calendar_id_start_date_idx" ON "events" USING btree ("calendar_id","start_date");