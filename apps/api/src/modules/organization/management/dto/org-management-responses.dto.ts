import { ApiProperty } from '@nestjs/swagger';

export class LocalizationResponseDto {
  @ApiProperty({ nullable: true, type: String, example: 'IN' }) country!: string | null;
  @ApiProperty({ nullable: true, type: String, example: 'India' }) countryName!: string | null;
  @ApiProperty({ example: 'Asia/Kolkata' }) timezone!: string;
  @ApiProperty({ example: 'INR' }) currency!: string;
  @ApiProperty({ example: 'en' }) defaultLanguage!: string;
  @ApiProperty({ type: [String], example: ['en', 'hi'] }) languages!: string[];
}

export class BrandingResponseDto {
  @ApiProperty({ format: 'uuid' }) organizationId!: string;
  @ApiProperty({ nullable: true, type: String }) logoUrl!: string | null;
  @ApiProperty({ nullable: true, type: String }) logoDarkUrl!: string | null;
  @ApiProperty({ nullable: true, type: String }) faviconUrl!: string | null;
  @ApiProperty({ example: '#4F46E5' }) primaryColor!: string;
  @ApiProperty({ example: '#0EA5E9' }) secondaryColor!: string;
  @ApiProperty({ example: '#F59E0B' }) accentColor!: string;
  @ApiProperty({ nullable: true, type: String }) fontFamily!: string | null;
  @ApiProperty({ nullable: true, type: String }) emailFooter!: string | null;
  @ApiProperty({ nullable: true, type: Date, description: 'null = never customised (defaults)' })
  updatedAt!: Date | null;
}

export class BusinessDayDto {
  @ApiProperty({ minimum: 0, maximum: 6 }) dayOfWeek!: number;
  @ApiProperty({ example: 'Monday' }) dayName!: string;
  @ApiProperty() isWorkingDay!: boolean;
  @ApiProperty({ nullable: true, type: String, example: '09:00' }) opensAt!: string | null;
  @ApiProperty({ nullable: true, type: String, example: '17:00' }) closesAt!: string | null;
}

export class BusinessHoursResponseDto {
  @ApiProperty({ example: 'Asia/Kolkata', description: 'Times are in this zone' }) timezone!: string;
  @ApiProperty({ type: () => BusinessDayDto, isArray: true }) days!: BusinessDayDto[];
}

export class WorkingDaysResponseDto {
  @ApiProperty({ type: [Number], example: [1, 2, 3, 4, 5] }) workingDays!: number[];
}

export class HolidayResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ example: '2026-11-08' }) date!: string;
  @ApiProperty() recurring!: boolean;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ example: '2027-11-08', description: 'Date in the requested ?year (recurring holidays)' })
  occursOn!: string;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class HolidayListResponseDto {
  @ApiProperty({ type: () => HolidayResponseDto, isArray: true }) holidays!: HolidayResponseDto[];
}

export class SettingsResponseDto {
  @ApiProperty({ format: 'uuid' }) organizationId!: string;
  @ApiProperty({ example: 'DD/MM/YYYY' }) dateFormat!: string;
  @ApiProperty({ enum: ['12h', '24h'] }) timeFormat!: string;
  @ApiProperty({ minimum: 0, maximum: 6 }) weekStartsOn!: number;
  @ApiProperty({ minimum: 1, maximum: 12 }) fiscalYearStartMonth!: number;
  @ApiProperty() allowMemberInvites!: boolean;
  @ApiProperty({ type: [String] }) allowedEmailDomains!: string[];
  @ApiProperty({ nullable: true, type: Date }) updatedAt!: Date | null;
}

export class CountryDto {
  @ApiProperty({ example: 'IN' }) code!: string;
  @ApiProperty({ example: 'India' }) name!: string;
}
export class TimeZoneDto {
  @ApiProperty({ example: 'Asia/Kolkata' }) code!: string;
  @ApiProperty({ example: '+05:30' }) offset!: string;
  @ApiProperty({ example: '(UTC+05:30) Asia/Kolkata' }) label!: string;
}
export class CurrencyDto {
  @ApiProperty({ example: 'INR' }) code!: string;
  @ApiProperty({ example: 'Indian Rupee' }) name!: string;
  @ApiProperty({ example: '₹' }) symbol!: string;
}
export class LanguageDto {
  @ApiProperty({ example: 'hi' }) code!: string;
  @ApiProperty({ example: 'Hindi' }) name!: string;
  @ApiProperty({ example: 'हिन्दी' }) nativeName!: string;
  @ApiProperty() rtl!: boolean;
}
