import {
  useCallback, useEffect, useRef, useState, type RefObject,
} from 'react';
import type { MuseAgentModel, MuseAgentStatus } from '../../../shared/muse-agent';
import { fetchMuseModels, fetchMuseStatus } from '../../agent/muse/client';
import { applyMuseAgentStatus } from '../../agent/model-selection';
import { t } from '../../i18n/locale';

interface RemoteStatusState {
  readonly status: MuseAgentStatus | null;
  readonly loading: boolean;
  readonly error: string | null;
}

interface RemoteStatusControl {
  readonly state: RemoteStatusState;
  readonly refresh: (silent?: boolean) => Promise<MuseAgentStatus | null>;
}

export interface MuseSettingsController {
  readonly status: MuseAgentStatus | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly modelBusy: boolean;
  readonly modelError: string | null;
  readonly models: readonly MuseAgentModel[];
  readonly refresh: () => Promise<MuseAgentStatus | null>;
  readonly discoverModels: () => Promise<readonly MuseAgentModel[]>;
}

function useMountedRef(): RefObject<boolean> {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return mounted;
}

function useMuseStatusControl(): RemoteStatusControl {
  const mounted = useMountedRef();
  const [state, setState] = useState<RemoteStatusState>({ status: null, loading: true, error: null });
  const refresh = useCallback(async (silent = false): Promise<MuseAgentStatus | null> => {
    if (!silent) setState((current) => ({ ...current, loading: true, error: null }));
    try {
      const status = await fetchMuseStatus();
      if (mounted.current) setState({ status, loading: false, error: null });
      return status;
    } catch {
      if (mounted.current) {
        setState((current) => ({
          ...current, loading: false, error: t('Could not reach the Muse service. Make sure the development server is running.'),
        }));
      }
      return null;
    }
  }, [mounted]);
  useEffect(() => { void refresh(); }, [refresh]);
  return { state, refresh };
}

function useMuseModels(autoDiscover: boolean) {
  const mounted = useMountedRef();
  const autoStarted = useRef(false);
  const requestGeneration = useRef(0);
  const [models, setModels] = useState<readonly MuseAgentModel[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reset = useCallback((): void => {
    requestGeneration.current += 1;
    autoStarted.current = false;
    if (!mounted.current) return;
    setModels([]);
    setBusy(false);
    setError(null);
  }, [mounted]);
  const discoverModels = useCallback(async (): Promise<readonly MuseAgentModel[]> => {
    const generation = ++requestGeneration.current;
    setBusy(true); setError(null);
    try {
      const response = await fetchMuseModels();
      if (generation !== requestGeneration.current) return [];
      if (response.error) {
        if (mounted.current) setError(t('Could not load models: {message}', { message: response.error }));
        return [];
      }
      if (mounted.current) setModels(response.models);
      return response.models;
    } catch {
      if (generation === requestGeneration.current && mounted.current) {
        setError(t('Could not load Muse models. Please try again.'));
      }
      return [];
    } finally {
      if (generation === requestGeneration.current && mounted.current) setBusy(false);
    }
  }, [mounted]);
  useEffect(() => {
    if (!autoDiscover) {
      reset();
      return;
    }
    if (autoStarted.current) return;
    autoStarted.current = true;
    void discoverModels();
  }, [autoDiscover, discoverModels, reset]);
  return { models, busy, error, discoverModels, reset };
}

export function useMuseSettings(savedModel?: string): MuseSettingsController {
  const remote = useMuseStatusControl();
  const models = useMuseModels(remote.state.status?.account?.loggedIn === true);
  useEffect(() => {
    if (remote.state.status) {
      applyMuseAgentStatus(remote.state.status, savedModel, models.models);
    }
  }, [models.models, remote.state.status, savedModel]);
  return {
    status: remote.state.status,
    loading: remote.state.loading,
    error: remote.state.error,
    modelBusy: models.busy,
    modelError: models.error,
    models: models.models,
    refresh: remote.refresh,
    discoverModels: models.discoverModels,
  };
}
