import { Controller, Delete, Get, HttpCode, Param, Post, Put } from "@nestjs/common";
import {
  WaterAddSchema,
  WaterGlassSchema,
  type WaterAddInput,
  type WaterDayDto,
  type WaterGlassInput,
} from "@fitr8/contracts";
import { UserId } from "../../common/auth/decorators.js";
import { ZodBody } from "../../common/http/zod.js";
import { wire } from "../../common/http/wire.js";
import { WaterService } from "./water.service.js";

/** Thin HTTP adapter: auth + validation here, rules in WaterService. */
@Controller("water")
export class WaterController {
  constructor(private readonly water: WaterService) {}

  /** Today's water target (with its reason), amount drunk and the entries (for undo). */
  @Get()
  async today(@UserId() userId: string): Promise<WaterDayDto> {
    return wire(this.water.today(userId));
  }

  /** Log a glass or bottle; returns the updated day. */
  @Post()
  async add(
    @UserId() userId: string,
    @ZodBody(WaterAddSchema) { ml }: WaterAddInput,
  ): Promise<WaterDayDto> {
    return wire(this.water.addToday(userId, ml));
  }

  /** Change the glass size (one "+" tap); returns the updated day. */
  @Put("glass")
  async glass(
    @UserId() userId: string,
    @ZodBody(WaterGlassSchema) { ml }: WaterGlassInput,
  ): Promise<WaterDayDto> {
    return wire(this.water.setGlassToday(userId, ml));
  }

  /** Undo one water entry. */
  @Delete(":id")
  @HttpCode(204)
  async remove(@UserId() userId: string, @Param("id") id: string) {
    await this.water.remove(userId, id);
  }
}
