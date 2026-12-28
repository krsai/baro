import useDocumentVisible from '../hooks/useDocumentVisible';
import React, { useEffect, useState } from 'react';
import {
  Box,
  CircularProgress,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import { useLanguage } from '../context/LanguageContext';

const LOADING_TEXT = {
  title: {
    ko: '작업 화면을 불러오는 중',
    en: 'Loading workspace',
    vi: 'Đang tải man hinh lam viec',
  },
  requests: {
    ko: '{count}개 요청 처리 중',
    en: '{count} requests in progress',
    vi: '{count} yeu cau dang duoc xu ly',
  },
  elapsed: {
    ko: '경과 {time}',
    en: 'Elapsed {time}',
    vi: 'Da qua {time}',
  },
};

const getLocalizedText = (languageCode, key, params = null) => {
  const bundle = LOADING_TEXT[key] || {};
  const template = bundle[languageCode] || bundle.en || '';
  if (!params || typeof params !== 'object') return template;
  return Object.entries(params).reduce(
    (message, [token, value]) => message.replace(`{${token}}`, String(value)),
    template
  );
};

const formatElapsed = (elapsedMs) => {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

const GlobalLoadingOverlay = ({
  open = false,
  startedAt = null,
  activeRequestCount = 0,
  title,
  fullscreen = false,
}) => {
  const { languageCode } = useLanguage();
  const visible = useDocumentVisible();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!open || !visible || !startedAt) return;
    setNow(Date.now());
    const timerId = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timerId);
  }, [open, visible, startedAt]);

  if (!open) return null;
  const elapsedMs = startedAt ? Math.max(0, now - startedAt) : 0;
  const requestStatusText = getLocalizedText(languageCode, 'requests', {
    count: activeRequestCount,
  });
  const elapsedText = getLocalizedText(languageCode, 'elapsed', {
    time: formatElapsed(elapsedMs),
  });

  return (
    <Box
      sx={{
        position: fullscreen ? 'fixed' : 'absolute',
        inset: 0,
        zIndex: fullscreen ? 1500 : (theme) => theme.zIndex.modal - 1,
        pointerEvents: 'auto',
      }}
    >
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          bgcolor: 'rgba(255,255,255,0.8)',
          backdropFilter: 'blur(2px)',
        }}
      />

      <Stack
        spacing={1.2}
        sx={{
          position: 'absolute',
          inset: 0,
          p: { xs: 2, md: 3 },
          opacity: 0.55,
        }}
      >
        <Skeleton variant="rounded" height={44} />
        <Skeleton variant="rounded" height={90} />
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.2}>
          <Skeleton variant="rounded" height={120} sx={{ flex: 1 }} />
          <Skeleton variant="rounded" height={120} sx={{ flex: 1 }} />
        </Stack>
        <Skeleton variant="rounded" height={190} />
      </Stack>

      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          width: 'min(460px, calc(100% - 32px))',
          margin: 'auto',
          mt: fullscreen ? '20vh' : '14vh',
        }}
      >
        <Paper elevation={6} sx={{ p: 2.5, borderRadius: 2 }}>
          <Stack spacing={1.5}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <CircularProgress size={44} thickness={4} aria-label={getLocalizedText(languageCode, 'title')} />
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  {title ?? getLocalizedText(languageCode, 'title')}
                </Typography>

              </Box>
            </Box>

            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
              <Typography variant="caption" color="text.secondary">
                {requestStatusText}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {elapsedText}
              </Typography>
            </Box>
          </Stack>
        </Paper>
      </Box>
    </Box>
  );
};

export default GlobalLoadingOverlay;
