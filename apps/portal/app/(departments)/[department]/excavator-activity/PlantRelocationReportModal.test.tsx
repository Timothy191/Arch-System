import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { relocateEquipmentToPlantAndReport } from './actions';
import { PlantRelocationReportModal } from './PlantRelocationReportModal';

jest.mock('./actions', () => ({
  relocateEquipmentToPlantAndReport: jest.fn(),
}));

const mockRelocate = relocateEquipmentToPlantAndReport as jest.MockedFunction<
  typeof relocateEquipmentToPlantAndReport
>;

describe('PlantRelocationReportModal', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('persists draft inputs in localStorage and submits relocation report', async () => {
    mockRelocate.mockResolvedValueOnce({
      success: true,
      relocatedMachineIds: ['m-1'],
      plantDepartmentId: 'plant-dept-1',
      breakdownIds: ['bd-1'],
      noteIds: ['note-1'],
    });

    const onSuccess = jest.fn();
    const onClose = jest.fn();

    render(
      <PlantRelocationReportModal
        isOpen={true}
        departmentId="dept-1"
        loadDate="2026-12-14"
        shiftType="day"
        siteLabel="Plant-Brakfontein"
        machines={[{ id: 'm-1', name: 'EX-12' }]}
        onClose={onClose}
        onSuccess={onSuccess}
      />
    );

    fireEvent.change(screen.getByLabelText(/Transport & Relocation Logistics/i), {
      target: { value: 'Flatbed #3 to Plant Bay 2' },
    });
    fireEvent.change(screen.getByLabelText(/Operational Failure Details/i), {
      target: { value: 'Main hydraulic pump pressure loss in pit' },
    });
    fireEvent.change(screen.getByLabelText(/Required Repair Actions/i), {
      target: { value: 'Replace hydraulic pump and pressure test' },
    });
    fireEvent.click(screen.getByRole('checkbox'));

    expect(
      window.localStorage.getItem('arch:excavator-activity:relocation-draft:v1:dept-1')
    ).toContain('Flatbed #3 to Plant Bay 2');

    fireEvent.click(screen.getByRole('button', { name: /Relocate & Submit Report/i }));

    await waitFor(() => {
      expect(mockRelocate).toHaveBeenCalledWith(
        expect.objectContaining({
          departmentId: 'dept-1',
          machineIds: ['m-1'],
          transportLogistics: 'Flatbed #3 to Plant Bay 2',
          safetyHandlingConfirmed: true,
        })
      );
      expect(onSuccess).toHaveBeenCalledWith(['m-1']);
      expect(onClose).toHaveBeenCalled();
    });
  });
});
