import type { Prisma } from '@prisma/client';

// The trade classification determines eligibility independently of handled items.
export const garmentOutsourcingPartnerWhere = (orgId: number): Prisma.OrganizationWhereInput => ({
  ownerOrgId: orgId,
  type: { in: ['PROCESS_OUTSOURCING', 'MATERIAL_SUPPLIER', 'LOGISTICS_PROVIDER'] },
  isActive: true,
  partnerClassifications: { some: {
    orgId,
    industries: { some: {
      orgId,
      industry: {
        isActive: true,
        retirement: null,
        nameKo: '의류 외주',
      },
    } },
  } },
});
