import { Controller, Get, HttpCode, Param, Post, UseGuards, UseInterceptors } from "@nestjs/common";
import type { AdminUserDetailDto, AdminUsersOverviewDto } from "@fitr8/contracts";
import { NoStoreInterceptor } from "../../common/http/no-store.interceptor.js";
import { Staff as Actor, StaffGuard } from "../admin/staff.guard.js";
import type { StaffActor } from "../admin/staff.service.js";
import { UsersAdminService } from "./users-admin.service.js";

/** The Users section of the admin (/admin/users): active users, signups, recently active people. */
@Controller("admin/users")
@UseGuards(StaffGuard)
@UseInterceptors(NoStoreInterceptor)
export class UsersAdminController {
  constructor(private readonly usersAdmin: UsersAdminService) {}

  @Get()
  overview(@Actor() actor: StaffActor): Promise<AdminUsersOverviewDto> {
    return this.usersAdmin.overview(actor);
  }

  /** One person's basics (no health values or meal contents). */
  @Get(":id")
  detail(@Actor() actor: StaffActor, @Param("id") id: string): Promise<AdminUserDetailDto> {
    return this.usersAdmin.detail(actor, id);
  }

  /** Reopen an account inside its 30-day deletion window (the person asked support by email). */
  @Post(":id/restore")
  @HttpCode(200)
  restore(@Actor() actor: StaffActor, @Param("id") id: string): Promise<AdminUserDetailDto> {
    return this.usersAdmin.restore(actor, id);
  }
}
