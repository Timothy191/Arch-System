// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

import { DEPARTMENTS, getDepartmentTabs } from '@repo/departments/data-access';
import { DepartmentLayout } from '@repo/ui/DepartmentLayout';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ActiveDepartmentSetter } from '@/components/nav/ActiveDepartmentSetter';

interface DepartmentLayoutProps {
  children: React.ReactNode;
  params: Promise<{ department: string }>;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ department: string }>;
}): Promise<Metadata> {
  const { department } = await params;
  const dept = DEPARTMENTS.find((d) => d.name === department);
  return {
    title: dept ? `${dept.displayName} | Arch OS` : 'Department | Arch OS',
  };
}

export default async function DepartmentRootLayout({ children, params }: DepartmentLayoutProps) {
  const { department } = await params;
  const dept = DEPARTMENTS.find((d) => d.name === department);
  if (!dept) notFound();

  const tabs = getDepartmentTabs(department);

  return (
    <div className="relative min-h-screen">
      <div className="relative z-10">
        <ActiveDepartmentSetter department={department} />
        <DepartmentLayout department={dept} tabs={tabs}>
          {children}
        </DepartmentLayout>
      </div>
    </div>
  );
}
