import { connection } from 'next/server';
import { getPlantProcessingWorkspaceData } from '~/features/departments/components/plant-processing/actions';
import { PlantHourlySheetClient } from '~/features/departments/components/plant-processing/PlantHourlySheetClient';
import { getDepartmentContext, requireDepartment } from '~/lib/dept-context';

export default async function DepartmentHourlySheetPage({
  params,
}: {
  params: Promise<{ department: string }>;
}) {
  await connection();
  const { department: deptSlug } = await params;
  requireDepartment(deptSlug, 'plant-processing');
  const { today } = await getDepartmentContext({
    department: deptSlug,
  });

  const plantData = await getPlantProcessingWorkspaceData(today);

  return (
    <PlantHourlySheetClient
      initialDate={plantData.currentDate}
      initialSheets={plantData.initialSheets}
      dataSource={plantData.dataSource}
      mode="sheet"
    />
  );
}
