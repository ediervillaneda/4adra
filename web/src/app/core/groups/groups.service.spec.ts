import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { GroupNotFoundError, GroupsService } from './groups.service';

const DEFAULT_PROFILE = {
  id: 'default',
  version: 1,
  name: 'Predeterminado',
  splitStrategy: 'EQUAL',
  balanceStrategy: 'CLASSIC',
  settlementStrategy: 'MINIMUM_TRANSACTIONS',
  currencyStrategy: 'HISTORIC_RATE',
  roundingStrategy: 'HALF_EVEN',
};

describe('GroupsService.getCalculationProfile', () => {
  function setUp(): { service: GroupsService; http: HttpTestingController } {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    return { service: TestBed.inject(GroupsService), http: TestBed.inject(HttpTestingController) };
  }

  it('shouldRequestTheGroupCalculationProfile', async () => {
    const { service, http } = setUp();

    const pending = service.getCalculationProfile('grp_casa');
    http
      .expectOne('/api/v1/groups/grp_casa/calculation-profile')
      .flush({ data: DEFAULT_PROFILE, meta: { requestId: 'req_1' } });

    expect(await pending).toEqual(DEFAULT_PROFILE);
  });

  it('shouldReportAGroupThatIsNotFound', async () => {
    const { service, http } = setUp();

    const pending = service.getCalculationProfile('grp_ajeno');
    http
      .expectOne('/api/v1/groups/grp_ajeno/calculation-profile')
      .flush(
        { error: { code: 'GROUP_NOT_FOUND', message: 'No existe', requestId: 'req_1' } },
        { status: 404, statusText: 'Not Found' },
      );

    await expect(pending).rejects.toBeInstanceOf(GroupNotFoundError);
  });
});
