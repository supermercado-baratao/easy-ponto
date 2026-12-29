ALTER TABLE "devices_sessions" DROP CONSTRAINT "devices_sessions_deviceCredentialsId_fkey";--> statement-breakpoint
ALTER TABLE "companies" DROP CONSTRAINT "companies_device_credentials_id_fkey";--> statement-breakpoint
DROP TABLE "devices_credentials";--> statement-breakpoint
DROP TABLE "devices_sessions";--> statement-breakpoint
ALTER TABLE "companies" DROP CONSTRAINT "companies_device_credentials_id_key";--> statement-breakpoint
ALTER TABLE "companies" DROP COLUMN "device_credentials_id";--> statement-breakpoint
ALTER TABLE "journey_rules" DROP COLUMN "max_daily_journey";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "on_device";