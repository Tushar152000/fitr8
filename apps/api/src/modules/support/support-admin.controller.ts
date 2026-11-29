import { Controller, Get, Param, Patch, Query, UseGuards, UseInterceptors } from "@nestjs/common";
import {
  SupportQuestionUpdateSchema,
  SupportQuestionsQuerySchema,
  type AdminSupportQuestionDto,
  type AdminSupportQuestionsDto,
  type SupportQuestionUpdateInput,
  type SupportQuestionsQuery,
} from "@fitr8/contracts";
import { NoStoreInterceptor } from "../../common/http/no-store.interceptor.js";
import { wire } from "../../common/http/wire.js";
import { ZodBody, ZodPipe } from "../../common/http/zod.js";
import { Staff as Actor, StaffGuard } from "../admin/staff.guard.js";
import type { StaffActor } from "../admin/staff.service.js";
import { SupportQuestionsService } from "./support-questions.service.js";

/** The Support questions section of the admin (/admin/support): what the help bot couldn't answer. */
@Controller("admin/support/questions")
@UseGuards(StaffGuard)
@UseInterceptors(NoStoreInterceptor)
export class SupportAdminController {
  constructor(private readonly questions: SupportQuestionsService) {}

  @Get()
  list(
    @Actor() actor: StaffActor,
    @Query(new ZodPipe(SupportQuestionsQuerySchema)) { status, page }: SupportQuestionsQuery,
  ): Promise<AdminSupportQuestionsDto> {
    return wire(this.questions.list(actor, status, page));
  }

  /** Mark a question answered (an FAQ now covers it), ignored, or open again. */
  @Patch(":id")
  setStatus(
    @Actor() actor: StaffActor,
    @Param("id") id: string,
    @ZodBody(SupportQuestionUpdateSchema) { status }: SupportQuestionUpdateInput,
  ): Promise<AdminSupportQuestionDto> {
    return wire(this.questions.setStatus(actor, id, status));
  }
}
