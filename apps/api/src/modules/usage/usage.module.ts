import { Global, Module } from "@nestjs/common";
import { UsageWindowsService } from "./usage-windows.service.js";

/** Daily AI allowances (`usage_windows`), used by meals, foods (labels), coach and reminders. */
@Global()
@Module({
  providers: [UsageWindowsService],
  exports: [UsageWindowsService],
})
export class UsageModule {}
