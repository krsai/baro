import {explainUserNotice} from '../../utils/userNotice';
import PersonalPhoneField from '../../components/PersonalPhoneField';
import {emitWorkspaceDataChanged} from '../../utils/workspaceDataEvents';
import { useEffect, useMemo, useState, useRef } from 'react';
import {
  Box, Button, Checkbox, FormControlLabel,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import PageSectionHeader from '../../components/PageSectionHeader';
import SaveButton from '../../components/SaveButton';
import { useAppActions } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import useUnsavedChanges from '../../hooks/useUnsavedChanges';
import { requestJSON } from '../../utils/apiClient';

const resolveNameFromEmail = (email) => {
  const normalized = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!normalized || !normalized.includes('@')) return '';
  return normalized.split('@')[0];
};

const resolveFallbackProfileName = ({ employeeName, userMetadata, email }) => {
  const profileName = typeof employeeName === 'string' ? employeeName.trim() : '';
  if (profileName) return profileName;

  const metadataCandidates = [
    userMetadata?.name,
    userMetadata?.full_name,
    userMetadata?.nickname,
  ];
  const metadataName = metadataCandidates.find(
    (candidate) => typeof candidate === 'string' && candidate.trim()
  );
  if (typeof metadataName === 'string' && metadataName.trim()) {
    return metadataName.trim();
  }

  return resolveNameFromEmail(email);
};

const buildProfileInfo = (data = {}, fallbackName = '') => ({
  email: data.email ?? '',
  name: data.name ?? fallbackName,
  phone: data.phone ?? '',
  bankName: data.bankName ?? '',
  bankAccountNumber: data.bankAccountNumber ?? '',
});

const COPY = { ko: {
  loading: '개인 정보를 불러오는 중입니다.',
  failed: '개인 정보를 불러오지 못했습니다.',
  retry: '다시 시도',
  conflict: '다른 곳에서 개인 정보를 변경했습니다. 최신 정보를 불러오면 현재 입력이 사라집니다.',
  reload: '입력 취소 후 최신 정보 불러오기',
  confirm: '계좌번호 다시 입력',
  mismatch: '계좌번호가 일치하지 않습니다.',
  remove: '계좌번호 삭제 확인',
  title: '\uAC1C\uC778 \uC815\uBCF4',
  email: '\uC774\uBA54\uC77C',
  name: '\uC774\uB984',
  phone: '\uC5F0\uB77D\uCC98',
  bankName: '\uC740\uD589',
  bankAccountNumber: '\uACC4\uC88C\uBC88\uD638',
  readOnly: '(\uC218\uC815 \uBD88\uAC00)',
  saveSuccess: '\uAC1C\uC778 \uC815\uBCF4\uAC00 \uC800\uC7A5\uB418\uC5C8\uC2B5\uB2C8\uB2E4.',
  saveError: '\uC800\uC7A5 \uC911 \uC624\uB958\uAC00 \uBC1C\uC0DD\uD588\uC2B5\uB2C8\uB2E4.',
}, en: {
  loading: 'Loading personal information…',
  failed: 'Could not load personal information.',
  retry: 'Retry',
  conflict: 'Your profile changed elsewhere. Reloading will discard your edits.',
  reload: 'Discard edits and reload',
  confirm: 'Re-enter account number',
  mismatch: 'Account numbers do not match.',
  remove: 'Confirm account number removal',
  title: 'Personal information', email: 'Email', name: 'Name', phone: 'Phone',
  bankName: 'Bank', bankAccountNumber: 'Account number', readOnly: '(Read only)',
  saveSuccess: 'Personal information saved.', saveError: 'Failed to save personal information.',
}, vi: {
  loading: 'Đang tải thông tin cá nhân…',
  failed: 'Không thể tải thông tin cá nhân.',
  retry: 'Thử lại',
  conflict: 'Thông tin đã thay đổi ở nơi khác. Tải lại sẽ xóa các chỉnh sửa của bạn.',
  reload: 'Hủy chỉnh sửa và tải lại',
  confirm: 'Nhập lại số tài khoản',
  mismatch: 'Số tài khoản không khớp.',
  remove: 'Xác nhận xóa số tài khoản',
  title: 'Thông tin cá nhân', email: 'Email', name: 'Họ tên', phone: 'Số điện thoại',
  bankName: 'Ngân hàng', bankAccountNumber: 'Số tài khoản', readOnly: '(Chỉ đọc)',
  saveSuccess: 'Đã lưu thông tin cá nhân.', saveError: 'Không thể lưu thông tin cá nhân.',
} };

const InfoRow = ({ label, value, name, disabled, onChange, readOnlyText }) => (
  <Box sx={{ minWidth: 0, gridColumn: name ? 'auto' : '1 / -1' }}>
    <Typography component="label" htmlFor={`personal-profile-${name || 'email'}`} variant="subtitle2" sx={{ display: 'block', color: 'text.secondary', mb: 0.5 }}>
      {label}
      {disabled && (
        <Typography component="span" variant="caption" sx={{ ml: 1, color: 'text.disabled' }}>
          {readOnlyText}
        </Typography>
      )}
    </Typography>
    {name==='phone'?<PersonalPhoneField id={`personal-profile-${name}`} name={name} inputProps={{'aria-label':label}} value={value} onChange={disabled?undefined:onChange} InputProps={{readOnly:disabled}}/>:<TextField
      fullWidth
      id={`personal-profile-${name || 'email'}`}
      name={name}
      inputProps={{ 'aria-label': label, ...(name==='name'?{'data-text-case':'person'}:{}) }}
      value={value}
      onChange={disabled ? undefined : onChange}
      InputProps={{ readOnly: disabled }}
      sx={{ '& .MuiInputBase-input': { fontWeight: 500 } }}
    />}
  </Box>
);

const fields = ['name','phone','bankName','bankAccountNumber'];
const completeProfile = data => Number.isInteger(data?.employeeId) && typeof data.revision==='string' && data.revision.length>0 &&
  ['email',...fields].every(key=>data[key]===null||typeof data[key]==='string');

const MyProfile = () => {
  const { activeOrgId, activeProfile, user } = useAuth();
  return <ProfileEditor key={JSON.stringify([activeOrgId,activeProfile?.employeeId,user?.id,user?.email])}/>;
};

const ProfileEditor = () => {
  const { languageCode } = useLanguage();
  const TEXT = COPY[languageCode] || COPY.en;
  const { showNotification } = useAppActions();
  const { updateActiveProfile, user, activeProfile, activeOrgId } = useAuth();
  const [formData, setFormData] = useState(buildProfileInfo());
  const [savedFormData, setSavedFormData] = useState(buildProfileInfo());
  const [isSaving, setIsSaving] = useState(false);
  const [revision,setRevision] = useState(null);
  const [phase,setPhase] = useState('loading');
  const [attempt,setAttempt] = useState(0);
  const [confirmation,setConfirmation] = useState('');
  const [remove,setRemove] = useState(false);
  const mounted=useRef(false);
  const fallbackProfileName=useRef(resolveFallbackProfileName({
    employeeName:activeProfile?.employeeName,userMetadata:user?.user_metadata,email:activeProfile?.email||user?.email,
  })).current;

  const applyProfile = data => {
    if(!completeProfile(data))throw new Error('PROFILE_INCOMPLETE');
    const next=buildProfileInfo(data,fallbackProfileName);
    setFormData(next);
    setSavedFormData(next);
    setRevision(data.revision);
    setConfirmation('');
    setRemove(false);
    setPhase('ready');
    return next;
  };

  useEffect(()=>{
    mounted.current=true;
    let active=true;
    requestJSON('/employees/me?orgId='+activeOrgId,{skipCache:true})
      .then(data=>{if(active)applyProfile(data);})
      .catch(()=>{if(active)setPhase('failed');});
    return ()=>{active=false;mounted.current=false;};
  },[activeOrgId,attempt]);

  const account=formData.bankAccountNumber.trim();
  const changedAccount=account!==savedFormData.bankAccountNumber.trim();
  const confirmed=!changedAccount||(account?confirmation.trim()===account:remove);
  const locked=isSaving||phase!=='ready';

  const isDirty = useMemo(
    () => JSON.stringify(formData) !== JSON.stringify(savedFormData),
    [formData, savedFormData]
  );
  useUnsavedChanges(isDirty);

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    if(name==='bankAccountNumber'){setConfirmation('');setRemove(false);}
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSave = async () => {
    if (!isDirty || locked || !confirmed || !revision) return;

    setIsSaving(true);
    try {
      const payload = {revision};
      for(const key of fields){
        if(formData[key]!==savedFormData[key])payload[key]=formData[key].trim();
      }
      if(changedAccount){
        if(account)payload.accountConfirmation=confirmation.trim();
        else payload.confirmRemoval=remove;
      }
      const saved = await requestJSON('/employees/me?orgId='+activeOrgId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if(!mounted.current)return;
      const nextFormData=applyProfile(saved);
      updateActiveProfile({
        employeeName: nextFormData.name?.trim() || null,
      });
      emitWorkspaceDataChanged({orgId:activeOrgId,topics:['employees','organization-profile'],source:'personal-profile',employeeIds:[saved.employeeId]});
      showNotification(TEXT.saveSuccess, 'success');
    } catch (error) {
      if(!mounted.current)return;
      if(error.status===409){setPhase('conflict');return;}
      showNotification(explainUserNotice(error, TEXT.saveError, languageCode), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Paper variant="outlined" sx={{ minWidth: 0, p: { xs: 2, sm: 3 }, borderRadius: 2 }}>
    <PageSectionHeader
      title={TEXT.title}
      titleVariant="h6"
      actions={(
        <SaveButton
          onClick={handleSave}
          disabled={!isDirty || locked || !confirmed}
          loading={isSaving}
        />
      )}
    />
      {phase==='loading'&&<Typography role="status">{TEXT.loading}</Typography>}
      {(phase==='failed'||phase==='conflict')&&<Box sx={{mt:2}}>
        <Typography role="alert">{phase==='failed'?TEXT.failed:TEXT.conflict}</Typography>
        <Button onClick={()=>{setPhase('loading');setAttempt(n=>n+1);}}>{phase==='failed'?TEXT.retry:TEXT.reload}</Button>
      </Box>}
      {revision&&<Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2.5, mt: 2.5 }}>
        <InfoRow
          label={TEXT.email}
          value={formData.email}
          disabled
          readOnlyText={TEXT.readOnly}
        />
        <InfoRow
          label={TEXT.name}
          name="name"
          value={formData.name}
          disabled={locked}
          onChange={handleInputChange}
          readOnlyText={TEXT.readOnly}
        />
        <InfoRow
          label={TEXT.phone}
          name="phone"
          value={formData.phone}
          disabled={locked}
          onChange={handleInputChange}
          readOnlyText={TEXT.readOnly}
        />
        <InfoRow
          label={TEXT.bankName}
          name="bankName"
          value={formData.bankName}
          disabled={locked}
          onChange={handleInputChange}
          readOnlyText={TEXT.readOnly}
        />
        <InfoRow
          label={TEXT.bankAccountNumber}
          name="bankAccountNumber"
          value={formData.bankAccountNumber}
          disabled={locked}
          onChange={handleInputChange}
          readOnlyText={TEXT.readOnly}
        />
        {changedAccount&&(account?
          <TextField fullWidth label={TEXT.confirm} id="personal-profile-confirm" autoComplete="off"
            value={confirmation} disabled={locked} onChange={event=>setConfirmation(event.target.value)}
            error={!!confirmation&&!confirmed} helperText={confirmation&&!confirmed?TEXT.mismatch:''}/>:
          <FormControlLabel label={TEXT.remove} control={<Checkbox checked={remove} disabled={locked}
            onChange={event=>setRemove(event.target.checked)}/>}/>)}
      </Box>}
      </Paper>
  );
};

export default MyProfile;
