import type { Prisma } from '@prisma/client';

// Match the two specific catalogue names,
// including entries registered without the space, never generic sewing.
export const sewingPartnerWhere = (orgId: number): Prisma.OrganizationWhereInput => ({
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
        partnerRole: { code: 'PROCESS_OUTSOURCING' },
        nameKo: { in: ['부분 봉제', '부분봉제', '완성 봉제', '완성봉제'] },
      },
    } },
  } },
});
