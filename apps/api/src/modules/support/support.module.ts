import { Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module.js";
import { SupportAdminController } from "./support-admin.controller.js";
import { SupportController } from "./support.controller.js";
import { SupportFaqService } from "./support-faq.service.js";
import { SupportQuestionsService } from "./support-questions.service.js";
import { SupportRetriever } from "./support-retriever.js";
import { SupportService } from "./support.service.js";

/**
 * The website support bot: answers visitors' questions from `support_faqs` (docs/CHATBOT.md) and
 * collects the ones it can't answer in `support_questions` for the admin's Support questions section.
 */
@Module({
  imports: [AdminModule],
  controllers: [SupportController, SupportAdminController],
  providers: [SupportService, SupportFaqService, SupportQuestionsService, SupportRetriever],
})
export class SupportModule {}
