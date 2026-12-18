import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '#common/controllers/decorators/public.decorator.js';
import { listCountries, listCurrencies, listLanguages, listTimeZones } from '#common/services/locale/reference-data.js';
import { CountryDto, CurrencyDto, LanguageDto, TimeZoneDto } from '../models/dto/org-management-responses.dto.js';

const CACHE = 'public, max-age=86400';

/** Dropdown data for country / time zone / currency / language pickers. */
@ApiTags('reference-data')
@Public()
@Controller('reference')
export class ReferenceDataController {
  @Get('countries')
  @Header('Cache-Control', CACHE)
  @ApiOperation({ summary: 'ISO 3166-1 countries, sorted by name' })
  @ApiOkResponse({ type: CountryDto, isArray: true })
  countries() {
    return listCountries();
  }

  @Get('timezones')
  @Header('Cache-Control', CACHE)
  @ApiOperation({ summary: 'IANA time zones with current UTC offset, sorted by offset' })
  @ApiOkResponse({ type: TimeZoneDto, isArray: true })
  timezones() {
    return listTimeZones();
  }

  @Get('currencies')
  @Header('Cache-Control', CACHE)
  @ApiOperation({ summary: 'ISO 4217 currencies with symbol' })
  @ApiOkResponse({ type: CurrencyDto, isArray: true })
  currencies() {
    return listCurrencies();
  }

  @Get('languages')
  @Header('Cache-Control', CACHE)
  @ApiOperation({ summary: 'Common languages (any valid BCP 47 tag is also accepted by the API)' })
  @ApiOkResponse({ type: LanguageDto, isArray: true })
  languages() {
    return listLanguages();
  }
}
