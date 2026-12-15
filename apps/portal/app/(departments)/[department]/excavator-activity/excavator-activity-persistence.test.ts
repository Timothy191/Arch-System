import type { ExcavatorShiftTelemetryDraft } from './ExcavatorShiftTelemetryControls';
import {
  getExcavatorActivityDataStorageKey,
  getExcavatorActivityUiStorageKey,
  loadExcavatorDataState,
  loadExcavatorUiState,
  mergePersistedConfigs,
  mergePersistedShiftDrafts,
  mergePersistedSubLedgers,
  saveExcavatorDataState,
  saveExcavatorUiState,
} from './excavator-activity-persistence';

describe('excavator-activity-persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('saves and loads UI state (selectedShift, activeSiteTabId)', () => {
    saveExcavatorUiState('dept-1', { selectedShift: 'night', activeSiteTabId: 'site-2' });
    expect(window.localStorage.getItem(getExcavatorActivityUiStorageKey('dept-1'))).toBeTruthy();
    expect(loadExcavatorUiState('dept-1')).toEqual({
      selectedShift: 'night',
      activeSiteTabId: 'site-2',
    });
  });

  it('saves and loads data state (configs, shiftDrafts, subLedgers, quickBlockDraft)', () => {
    saveExcavatorDataState('dept-1', '2026-12-14', {
      configs: {
        'ex-1|day': { siteId: 'site-1', blockId: 'block-1', material: 'Coal', updatedAt: 100 },
      },
      shiftDrafts: {
        'ex-1|day': {
          operatorId: 'op-1',
          startSmrInput: '120.5',
          stopSmrInput: '130.0',
          comment: 'Running well',
          isDirty: true,
          updatedAt: 100,
        },
      },
      subLedgers: {
        'ex-1|day': {
          ledger: {
            Waste: [{ dumperId: 'dt-1', dumperName: 'DT-01', loads: 5, binFactor: 20, bcm: 100 }],
            Coal: [],
            Plant: [],
            Other: [],
          },
          isDirty: true,
          updatedAt: 100,
        },
      },
      quickBlockDraft: { excavatorId: 'ex-1', name: 'Block C', code: 'BLK-C' },
    });

    const loaded = loadExcavatorDataState('dept-1', '2026-12-14');
    expect(
      window.localStorage.getItem(getExcavatorActivityDataStorageKey('dept-1', '2026-12-14'))
    ).toBeTruthy();
    expect(loaded.configs['ex-1|day']?.blockId).toBe('block-1');
    expect(loaded.shiftDrafts['ex-1|day']?.operatorId).toBe('op-1');
    expect(loaded.subLedgers['ex-1|day']?.ledger.Waste[0]?.loads).toBe(5);
    expect(loaded.quickBlockDraft?.name).toBe('Block C');
  });

  it('merges persisted configs only for the active shift', () => {
    const merged = mergePersistedConfigs(
      {
        sites: { 'ex-1': 'site-old' },
        blocks: { 'ex-1': '' },
        materials: { 'ex-1': 'Waste' },
        subCategories: { 'ex-1': '' },
      },
      {
        'ex-1|day': { siteId: 'site-new', blockId: 'blk-2', material: 'Coal', updatedAt: 100 },
        'ex-1|night': { siteId: 'site-night', blockId: 'blk-9', updatedAt: 200 },
      },
      'day'
    );

    expect(merged.sites['ex-1']).toBe('site-new');
    expect(merged.blocks['ex-1']).toBe('blk-2');
    expect(merged.materials['ex-1']).toBe('Coal');
  });

  it('merges persisted shiftDrafts when dirty or server is empty', () => {
    const baseDraft: ExcavatorShiftTelemetryDraft = {
      operatorId: '',
      startSmrInput: '',
      stopSmrInput: '',
      comment: '',
      status: undefined,
      isDirty: false,
      isSaving: false,
      error: null,
      lastSavedAt: null,
    };

    const merged = mergePersistedShiftDrafts(
      { 'ex-1|day': baseDraft },
      {
        'ex-1|day': {
          operatorId: 'op-2',
          startSmrInput: '500',
          stopSmrInput: '508',
          comment: 'Persisted comment',
          isDirty: true,
          updatedAt: 100,
        },
      }
    );

    expect(merged['ex-1|day']?.operatorId).toBe('op-2');
    expect(merged['ex-1|day']?.startSmrInput).toBe('500');
    expect(merged['ex-1|day']?.isDirty).toBe(true);
  });

  it('merges persisted subLedgers and tracks dirty keys', () => {
    const { nextSubLedgers, dirtyKeys } = mergePersistedSubLedgers(
      { 'ex-1|day': { Waste: [], Coal: [], Plant: [], Other: [] } },
      {
        'ex-1|day': {
          ledger: {
            Waste: [{ dumperId: 'dt-1', dumperName: 'DT-01', loads: 3, binFactor: 18, bcm: 54 }],
            Coal: [],
            Plant: [],
            Other: [],
          },
          isDirty: true,
          updatedAt: 100,
        },
      }
    );

    expect(nextSubLedgers['ex-1|day']?.Waste).toHaveLength(1);
    expect(dirtyKeys).toEqual(['ex-1|day']);
  });
});
