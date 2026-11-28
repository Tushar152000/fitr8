import { Global, Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module.js";
import { UsersAdminController } from "./users-admin.controller.js";
import { UsersAdminService } from "./users-admin.service.js";
import { UsersController } from "./users.controller.js";
import { UsersService } from "./users.service.js";
import { WelcomeEmailJob } from "./welcome-email.job.js";

/**
 * Global because nearly every module needs the user's timezone. Also sends the welcome email, and
 * serves the admin's Users section (/api/admin/users, behind StaffGuard).
 */
@Global()
@Module({
  imports: [AdminModule],
  controllers: [UsersController, UsersAdminController],
  providers: [UsersService, WelcomeEmailJob, UsersAdminService],
  exports: [UsersService],
})
export class UsersModule {}
