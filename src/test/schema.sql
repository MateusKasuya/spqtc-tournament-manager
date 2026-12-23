CREATE TABLE "badges" (
	"id" serial PRIMARY KEY NOT NULL,
	"player_id" integer NOT NULL,
	"season_id" integer NOT NULL,
	"type" text NOT NULL,
	"position" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "badges_season_id_player_id_type_unique" UNIQUE("season_id","player_id","type")
);

CREATE TABLE "blind_structures" (
	"id" serial PRIMARY KEY NOT NULL,
	"tournament_id" integer NOT NULL,
	"level" integer NOT NULL,
	"small_blind" integer NOT NULL,
	"big_blind" integer NOT NULL,
	"ante" integer DEFAULT 0 NOT NULL,
	"duration_minutes" integer NOT NULL,
	"is_break" boolean DEFAULT false NOT NULL,
	"is_addon_level" boolean DEFAULT false NOT NULL,
	"is_big_ante" boolean DEFAULT false NOT NULL,
	CONSTRAINT "blind_structures_tournament_id_level_unique" UNIQUE("tournament_id","level")
);

CREATE TABLE "blind_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"levels" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "credentials" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"password" text,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "participants" (
	"id" serial PRIMARY KEY NOT NULL,
	"tournament_id" integer NOT NULL,
	"player_id" integer NOT NULL,
	"buy_in_paid" boolean DEFAULT false NOT NULL,
	"rebuy_count" integer DEFAULT 0 NOT NULL,
	"addon_count" integer DEFAULT 0 NOT NULL,
	"bonus_chip_used" boolean DEFAULT false NOT NULL,
	"finish_position" integer,
	"deal_position" integer,
	"points_earned" numeric(10, 2) DEFAULT '0' NOT NULL,
	"prize_amount" integer DEFAULT 0 NOT NULL,
	"current_bounty" integer DEFAULT 0 NOT NULL,
	"eliminated_by_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"bounties_collected" integer DEFAULT 0 NOT NULL,
	"eliminated_at" timestamp with time zone,
	"status" text DEFAULT 'registered' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "participants_tournament_id_player_id_unique" UNIQUE("tournament_id","player_id")
);

CREATE TABLE "players" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"nickname" text,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "players_nickname_unique" UNIQUE("nickname")
);

CREATE TABLE "prize_structures" (
	"id" serial PRIMARY KEY NOT NULL,
	"tournament_id" integer NOT NULL,
	"position" integer NOT NULL,
	"percentage" numeric(5, 2) NOT NULL,
	CONSTRAINT "prize_structures_tournament_id_position_unique" UNIQUE("tournament_id","position")
);

CREATE TABLE "prize_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"levels" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL
);

CREATE TABLE "seasons" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date,
	"is_active" boolean DEFAULT true NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"token" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_unique" UNIQUE("token")
);

CREATE TABLE "tournaments" (
	"id" serial PRIMARY KEY NOT NULL,
	"tournament_type" text DEFAULT 'normal' NOT NULL,
	"bounty_percentage" integer DEFAULT 50 NOT NULL,
	"season_id" integer,
	"name" text NOT NULL,
	"date" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"finished_at" timestamp with time zone,
	"buy_in_amount" integer NOT NULL,
	"rebuy_amount" integer DEFAULT 0 NOT NULL,
	"addon_amount" integer DEFAULT 0 NOT NULL,
	"initial_chips" integer NOT NULL,
	"rebuy_chips" integer DEFAULT 0 NOT NULL,
	"addon_chips" integer DEFAULT 0 NOT NULL,
	"bonus_chip_amount" integer DEFAULT 0 NOT NULL,
	"max_rebuys" integer DEFAULT 0 NOT NULL,
	"allow_addon" boolean DEFAULT false NOT NULL,
	"ranking_fee_amount" integer DEFAULT 0 NOT NULL,
	"points_multiplier_hundredths" integer DEFAULT 100 NOT NULL,
	"current_blind_level" integer DEFAULT 0 NOT NULL,
	"timer_running" boolean DEFAULT false NOT NULL,
	"timer_remaining_secs" integer,
	"timer_started_at" timestamp with time zone,
	"break_active" boolean DEFAULT false NOT NULL,
	"level_remaining_secs" integer,
	"break_total_secs" integer,
	"mesa_version" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "transactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"tournament_id" integer NOT NULL,
	"player_id" integer NOT NULL,
	"type" text NOT NULL,
	"amount" integer NOT NULL,
	"bounty_change" integer DEFAULT 0 NOT NULL,
	"related_participant_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"nickname" text,
	"role" text DEFAULT 'player' NOT NULL,
	"avatar_url" text,
	"email_verified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_nickname_unique" UNIQUE("nickname")
);

CREATE TABLE "verifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "badges" ADD CONSTRAINT "badges_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "badges" ADD CONSTRAINT "badges_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "blind_structures" ADD CONSTRAINT "blind_structures_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "blind_templates" ADD CONSTRAINT "blind_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "credentials" ADD CONSTRAINT "credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "participants" ADD CONSTRAINT "participants_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "participants" ADD CONSTRAINT "participants_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "players" ADD CONSTRAINT "players_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "prize_structures" ADD CONSTRAINT "prize_structures_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "prize_templates" ADD CONSTRAINT "prize_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_tournament_id_tournaments_id_fk" FOREIGN KEY ("tournament_id") REFERENCES "public"."tournaments"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_related_participant_id_participants_id_fk" FOREIGN KEY ("related_participant_id") REFERENCES "public"."participants"("id") ON DELETE set null ON UPDATE no action;
CREATE INDEX "badges_player_idx" ON "badges" USING btree ("player_id");
CREATE INDEX "credentials_user_idx" ON "credentials" USING btree ("user_id");
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");
CREATE INDEX "tournaments_season_status_idx" ON "tournaments" USING btree ("season_id","status");
CREATE INDEX "transactions_tournament_id_idx" ON "transactions" USING btree ("tournament_id");
CREATE INDEX "verifications_identifier_idx" ON "verifications" USING btree ("identifier");
