CREATE TABLE "event_exceptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"original_starts_at" timestamp with time zone,
	"original_start_date" date,
	"is_cancelled" boolean DEFAULT false NOT NULL,
	"title" text,
	"description" text,
	"location" text,
	"all_day" boolean,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"timezone" text,
	"start_date" date,
	"end_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_exceptions_original_starts_at_unique" UNIQUE("event_id","original_starts_at"),
	CONSTRAINT "event_exceptions_original_start_date_unique" UNIQUE("event_id","original_start_date"),
	CONSTRAINT "event_exceptions_original" CHECK (num_nonnulls("event_exceptions"."original_starts_at", "event_exceptions"."original_start_date") = 1),
	CONSTRAINT "event_exceptions_timing" CHECK (case
        when "event_exceptions"."all_day" is null
          then num_nonnulls("event_exceptions"."starts_at", "event_exceptions"."ends_at", "event_exceptions"."timezone", "event_exceptions"."start_date", "event_exceptions"."end_date") = 0
        when "event_exceptions"."all_day"
          then num_nonnulls("event_exceptions"."start_date", "event_exceptions"."end_date") = 2
            and num_nonnulls("event_exceptions"."starts_at", "event_exceptions"."ends_at", "event_exceptions"."timezone") = 0
            and "event_exceptions"."end_date" > "event_exceptions"."start_date"
        else num_nonnulls("event_exceptions"."start_date", "event_exceptions"."end_date") = 0
          and num_nonnulls("event_exceptions"."starts_at", "event_exceptions"."ends_at", "event_exceptions"."timezone") = 3
          and "event_exceptions"."ends_at" > "event_exceptions"."starts_at"
        end)
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "rrule" text;--> statement-breakpoint
ALTER TABLE "event_exceptions" ADD CONSTRAINT "event_exceptions_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;