import {hierarchyBranch} from '../../../components/hierarchyStyles';
import {explainUserNotice} from '../../../utils/userNotice';
import useNavigationOrder from '../../../hooks/useNavigationOrder';
import {usePageDialogs} from '../../../components/PageDialogProvider';
import {applyNavigationOrder,moveNavigationNode,navigationNodeId} from '../../../utils/navigationOrder.mjs';
import {companyMenuBlueprint,companyMenuRoleState} from '../../../utils/companyMenuContract.mjs';
import {ORG_ROLE_KEYS} from '../../../constants/organizationAccess';
import {getStaticOptionLabel} from '../../../constants/staticOptionRegistry';
import {fetchRoleAccessPolicy,saveRoleAccessPolicy} from '../../../utils/roleAccessPolicy';
import {accessPolicyLayoutText} from '../../../constants/accessPolicyLayout';
import {subscribeWorkspaceDataChanged} from '../../../utils/workspaceDataEvents';
import {subscriberAccessText} from '../../../constants/subscriberAccess';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import React from 'react';
import DragIndicator from '@mui/icons-material/DragIndicator';
import {DndContext,PointerSensor,useSensor,useSensors,useDraggable,useDroppable,closestCenter,DragOverlay} from '@dnd-kit/core';
import {IconButton,Button,Checkbox,Paper,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Typography} from '@mui/material';
import Alert from "../../../components/AppNotice";
import AppPageContainer from '../../../components/AppPageContainer';
import { useAuth } from '../../../context/AuthContext';
import { useAppActions } from '../../../context/AppContext';
import { useLanguage } from '../../../context/LanguageContext';
import { useMenuBlueprint } from '../../../context/MenuBlueprintContext';
import { getUiMessage } from '../../../constants/uiMessages';
import { resolveFeatureByPath } from '../../../utils/accessControl';
import {
  getDefaultRoleAccessPolicy,
  ORG_TYPE_KEYS,
  ROLE_ACCESS_POLICY_SCHEMA_VERSION,
} from '../../../utils/roleAccessPolicyCore.mjs';

const ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY = '__schemaVersion';
const NON_EDITABLE_FEATURE_KEYS = new Set([
  'SUBSCRIPTION',
  'SYSTEM_SETTING',
  'SYSTEM_ONBOARDING',
  'ATTRIBUTE',
]);

const buildMenuTree = (nodes = [], parentId = 'root', orgType = 'SERVICE') =>
  (Array.isArray(nodes) ? nodes : [])
    .map((node, index) => {
      const nodeLabel = String(node?.label || '').trim();
      const path = String(node?.path || '').trim();
      const nodeId = `${parentId}:${node?.menuGroupKey || path || index}`;

      const childNodes=node?.children;
      if (Array.isArray(childNodes) && childNodes.length > 0) {
        const children = buildMenuTree(childNodes, nodeId, orgType);
        if (children.length === 0) return null;
        return {
          id: nodeId,
          type: 'group',
          menuGroupKey: node.menuGroupKey,
          isParent: true,
          label: nodeLabel || '-',
          industryLabels: {[orgType]: nodeLabel || '-'},
          icon: node?.icon || null,
          children,
          permissionGroups: children.flatMap(child => child.type === 'group' ? child.permissionGroups : child.featureKeys.length ? [child.featureKeys] : []),
          featureKeys: Array.from(
            new Set(children.flatMap((child) => child.featureKeys || []))
          ),
        };
      }

      if (!path) return null;
      const featureKey = resolveFeatureByPath(path,orgType);
      if (NON_EDITABLE_FEATURE_KEYS.has(featureKey)) return null;
      const permissionOptions = (node.accessChildren || []).map(child => ({label:child.label,path:child.path,featureKey:resolveFeatureByPath(child.path,orgType)})).filter(child=>child.featureKey && !NON_EDITABLE_FEATURE_KEYS.has(child.featureKey));
      const featureKeys = permissionOptions.length ? [...new Set(permissionOptions.map(child=>child.featureKey))] : featureKey && !NON_EDITABLE_FEATURE_KEYS.has(featureKey) ? [featureKey] : [];
      if (!featureKey && !permissionOptions.length) return null;
      return {
        id: nodeId,
        type: 'menu',
        label: nodeLabel || path,
        industryLabels: {[orgType]: nodeLabel || path},
        industryNodes: {[orgType]: {path,featureKeys,permissionOptions,disabled:Boolean(node?.disabled)}},
        icon: node?.icon || null,
        path,
        featureKey,
        featureKeys,
        permissionOptions,
        fixedAccess: featureKeys.length === 0 || featureKeys.every(key=>key==='PROFILE'),
        disabled: Boolean(node?.disabled),
      };
    })
    .filter(Boolean);

const flattenMenuTree = (nodes = [], depth = 0) =>
  (Array.isArray(nodes) ? nodes : []).flatMap((node) => [
    {
      ...node,
      depth,
    },
    ...(node.type === 'group' ? flattenMenuTree(node.children, depth + 1) : []),
  ]);

const toEditablePolicy = (policy) => {
  const defaults = getDefaultRoleAccessPolicy();
  const source =
    policy && typeof policy === 'object' && !Array.isArray(policy) ? policy : defaults;
  const sourceSchemaVersion = Number(source?.[ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY]);
  return {
    [ROLE_ACCESS_POLICY_SCHEMA_VERSION_KEY]:
      Number.isFinite(sourceSchemaVersion) && sourceSchemaVersion > 0
        ? sourceSchemaVersion
        : ROLE_ACCESS_POLICY_SCHEMA_VERSION,
    ...defaults,
    ...Object.fromEntries(Object.values(ORG_TYPE_KEYS).map(type=>[type,{...defaults[type],...(source[type]||{})}])),
  };
};

const TYPES=['MANUFACTURER','SERVICE'];
const mergeMenus=(left,right)=>{
 const result=[...left];
 const key=node=>node.path||node.id;
 for(const [i,node] of right.entries()){
  const index=result.findIndex(item=>key(item)===key(node));
  if(index<0){
   // Keep industry-only entries before their next shared sibling.
   const anchor=right.slice(i+1).find(next=>result.some(item=>key(item)===key(next)));
   const at=anchor?result.findIndex(item=>key(item)===key(anchor)):result.length;
   result.splice(at,0,node);
   continue;
  }
  const existing=result[index];
  result[index]={
   ...existing,
   industryLabels:{...existing.industryLabels,...node.industryLabels},
   industryNodes:{...existing.industryNodes,...node.industryNodes},
   ...(node.type==='group'?{children:mergeMenus(existing.children,node.children)}:{}),
  };
 }
 return result;
};
function ReorderRow({row,parentId,locked,onMove,children,...props}){
 const {languageCode}=useLanguage();
 const label={ko:'순서 변경',en:'Reorder',vi:'Đổi Thứ Tự'}[languageCode]||'Reorder';
 const id=navigationNodeId(row),data={parentId,row};
 const drag=useDraggable({id,data,disabled:locked}),drop=useDroppable({id,data,disabled:locked});
 const handle=<IconButton {...drag.attributes} {...drag.listeners} data-menu-drag-handle={id} aria-label={`${row.label} ${label}`} title={label} disabled={locked} size="small" onKeyDown={event=>{if(['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();event.stopPropagation();onMove(event.key==='ArrowUp'?-1:1);}}} sx={{mr:1,color:'text.disabled',touchAction:'none',cursor:locked?'default':'grab','&:active':{cursor:'grabbing'}}}><DragIndicator fontSize="small"/></IconButton>;
 return <TableRow {...props} ref={node=>{drag.setNodeRef(node);drop.setNodeRef(node);}} data-record-interaction="drag" sx={{...props.sx,opacity:drag.isDragging?.4:1,outline:drop.isOver?'2px solid var(--ui-color-primary, #2f75ed)':undefined,outlineOffset:-2}}>{children(handle)}</TableRow>;
}
function AccessPolicyBoard(){
 const {activeProfile}=useAuth(),{languageCode}=useLanguage(),{showNotification}=useAppActions();
 const allowed=activeProfile?.entryType==='SYSTEM'&&activeProfile?.systemRole==='SYSTEM_ADMIN';
 const blueprint=useMenuBlueprint();
 const ordering=useNavigationOrder(allowed,activeProfile?.entryType,true);
 const dialogs=usePageDialogs();
 const t=subscriberAccessText[languageCode]||subscriberAccessText.en,layout=accessPolicyLayoutText[languageCode]||accessPolicyLayoutText.en;

 const [saving,setSaving]=React.useState(false);
 const [dragged,setDragged]=React.useState(null);
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:5}}));
 const [policy,setPolicy]=React.useState(null),[original,setOriginal]=React.useState(null),[roleError,setRoleError]=React.useState(false);
 const [noticeRoleErrorCause,setNoticeRoleErrorCause]=React.useState(null);
 const roleState=React.useRef({dirty:false,saving:false});
 const loadRoles=React.useCallback(async()=>{(setNoticeRoleErrorCause(null), setRoleError(false));try{const value=toEditablePolicy((await fetchRoleAccessPolicy()).policy);if(!roleState.current.dirty&&!roleState.current.saving){setPolicy(value);setOriginal(value);}}catch (noticeFailure){(setNoticeRoleErrorCause(noticeFailure), setRoleError(true));}},[]);
 React.useEffect(()=>{if(allowed)loadRoles();},[allowed,loadRoles]);
 const tree=React.useMemo(()=>applyNavigationOrder(mergeMenus(...TYPES.map(type=>buildMenuTree(companyMenuBlueprint(blueprint,key=>getUiMessage(key,key,languageCode),type),'root',type))),ordering.draft),[blueprint,languageCode,ordering.draft]);
 const rows=React.useMemo(()=>flattenMenuTree(tree),[tree]);
 const roles=Object.values(ORG_ROLE_KEYS);
 const menuLabel=row=>{
  const entries=TYPES.filter(type=>row.industryLabels?.[type]);
  if(new Set(entries.map(type=>row.industryLabels[type])).size<=1)return row.label;
  return entries.map(type=><Typography component="span" display="block" key={type}>{type==='MANUFACTURER'?t.factory:t.logistics}: {row.industryLabels[type]}</Typography>);
 };
 const labels=roles.map(role=>getStaticOptionLabel('orgRole',role,role,languageCode));
 const inheritedRoleText={ko:'다른 보직의 허용 권한을 포함합니다.',en:'Includes permissions granted to other roles.',vi:'Bao gồm quyền được cấp cho vai trò khác.'}[languageCode]||'Includes permissions granted to other roles.';
 const roleDirty=!!policy&&JSON.stringify(policy)!==JSON.stringify(original),dirty=roleDirty||ordering.dirty;
 roleState.current={dirty:roleDirty,saving};
 React.useEffect(()=>{
  if(!allowed)return;
  const refresh=()=>{if(document.visibilityState==='visible'&&!roleState.current.dirty&&!roleState.current.saving)void loadRoles();};
  const unsubscribe=subscribeWorkspaceDataChanged(event=>{if(event?.topics?.includes('navigation-policy'))refresh();});
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{unsubscribe();window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[allowed,loadRoles]);
 useUnsavedChanges(dirty);
 const locked=ordering.loading||saving||!ordering.loaded||!policy||roleError;
 const positionFor=row=>{
  const parent=row.depth===0?'root':row.id.split(':').slice(0,-1).join(':'),parentNode=rows.find(node=>node.id===parent);
  const parentId=row.depth===0?'root':navigationNodeId(parentNode||{}),siblings=row.depth===0?tree:parentNode?.children||[],index=siblings.findIndex(node=>node.id===row.id);
  return {parentId,siblings,index};
 };
 const finishDrag=({active,over})=>{setDragged(null);if(locked||!over||active.id===over.id||active.data.current.parentId!==over.data.current.parentId)return;
  const {parentId,siblings,index}=positionFor(active.data.current.row),target=siblings.findIndex(node=>navigationNodeId(node)===over.id);
  if(index<0||target<0)return;
  ordering.setDraft(previous=>{let next=previous;const step=target>index?1:-1;for(let i=index;i!==target;i+=step)next=moveNavigationNode(applyNavigationOrder(tree,next),next,parentId,active.id,step);return next;});
 };
 const toggleRole=(type,features,role,checked)=>setPolicy(previous=>({...previous,[type]:{...previous[type],[role]:checked?[...new Set([...previous[type][role],...features])]:previous[type][role].filter(key=>!features.includes(key))}}));
 const save=async()=>{if(locked||!dirty)return;setSaving(true);try{if(ordering.dirty)await ordering.save();if(roleDirty){const saved=toEditablePolicy(await saveRoleAccessPolicy(policy));setPolicy(saved);setOriginal(saved);}showNotification(layout.saved,'success');}catch (noticeFailure){showNotification(explainUserNotice(noticeFailure, layout.partial, languageCode),'error');}finally{setSaving(false);}};
 return <AppPageContainer title={getUiMessage('menu.accessPolicy','Access policy',languageCode)} titleActions={allowed?<Button variant="contained" disabled={locked||!dirty} onClick={save}>{layout.save}</Button>:null}>
 {!allowed?<Alert severity="error">{t.denied}</Alert>:<>
 {ordering.error&&<Alert severity="error" action={<Button onClick={async()=>{if(!ordering.dirty||await dialogs.confirm('',{purpose:'discard'}))ordering.reload({discard:true});}} disabled={saving}>{layout.reload}</Button>}>{t[ordering.error]}</Alert>}
 {roleError&&<Alert cause={noticeRoleErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={loadRoles} disabled={saving}>{layout.reload}</Button>}>{t.failed}</Alert>}
 <DndContext sensors={sensors} accessibility={{screenReaderInstructions:{draggable:{ko:'드래그하거나 위·아래 방향키로 순서를 변경하세요.',en:'Drag or use the up and down arrow keys to reorder.',vi:'Kéo hoặc dùng phím mũi tên lên và xuống để đổi thứ tự.'}[languageCode]||'Drag or use the up and down arrow keys to reorder.'}}} collisionDetection={args=>closestCenter({...args,droppableContainers:args.droppableContainers.filter(item=>item.data.current?.parentId===args.active.data.current?.parentId)})} onDragStart={({active})=>setDragged(active.data.current.row)} onDragCancel={()=>setDragged(null)} onDragEnd={finishDrag}>
 <Paper variant="outlined" sx={{overflow:'hidden',borderRadius:2}}><TableContainer><Table data-table-kind="entry" size="small" stickyHeader sx={{minWidth:900}}>
 <TableHead><TableRow><TableCell rowSpan={2}>{getUiMessage('accessPolicy.menuTree','Menu structure',languageCode)}</TableCell>{TYPES.map(type=><TableCell key={type} align="center" colSpan={roles.length}>{type==='MANUFACTURER'?t.factory:t.logistics}</TableCell>)}</TableRow><TableRow>{TYPES.map(type=><React.Fragment key={type}>{roles.map((role,index)=><TableCell key={role} data-menu-role={type+':'+role} align="center" sx={index===0?{borderLeft:1,borderColor:'divider'}:undefined}>{labels[index]}</TableCell>)}</React.Fragment>)}</TableRow></TableHead>
 <TableBody>{rows.map((row,index)=>{
 const position=positionFor(row),onMove=delta=>{if(!locked)ordering.setDraft(previous=>moveNavigationNode(tree,previous,position.parentId,navigationNodeId(row),delta));};
 if(row.type==='group')return <ReorderRow key={row.id} row={row} parentId={position.parentId} locked={locked} onMove={onMove} data-menu-group={row.menuGroupKey} sx={{bgcolor:'action.hover'}}>{handle=><TableCell colSpan={1+TYPES.length*roles.length}><Typography variant="subtitle2" fontWeight={700}>{handle}{menuLabel(row)}</Typography></TableCell>}</ReorderRow>;
 return <ReorderRow key={row.path} row={row} parentId={position.parentId} locked={locked} onMove={onMove} data-menu-path={row.path}>{handle=><>
 <TableCell sx={row.depth?hierarchyBranch({left:theme=>theme.spacing(row.depth*2),width:theme=>theme.spacing(1.5),continued:rows[index+1]?.depth>=row.depth}):undefined}><Typography sx={{pl:row.depth*2}}>{handle}{menuLabel(row)}</Typography></TableCell>
 {TYPES.map(type=>{
 const node=row.industryNodes?.[type],features=node?.featureKeys||[];
 const industryLabel=type==='MANUFACTURER'?t.factory:t.logistics;
 return <React.Fragment key={type}>
 {roles.map((role,index)=>{
  const state=companyMenuRoleState(node,type,role,policy);
  return <TableCell key={role} data-menu-role={type+':'+role} data-menu-access={state.allowed?'allowed':'denied'} data-menu-inherited={state.inherited?'true':undefined} align="center" title={state.inherited?inheritedRoleText:undefined} sx={index===0?{borderLeft:1,borderColor:'divider'}:undefined}>
   {!state.supported?<Typography variant="caption" color="text.disabled">{String.fromCharCode(8212)}</Typography>:<Checkbox size="small" checked={state.allowed} indeterminate={state.partial} disabled={locked||!state.eligible||state.inherited||row.fixedAccess} onChange={(_,checked)=>toggleRole(type,features,role,checked)} slotProps={{input:{'aria-label':industryLabel+' '+(row.industryLabels?.[type]||row.label)+' '+labels[index]}}}/>}
  </TableCell>;
 })}
 </React.Fragment>;
 })}
 </>}</ReorderRow>;
 })}</TableBody></Table></TableContainer></Paper><DragOverlay>{dragged?<Paper variant="outlined" sx={{p:1,display:'flex',alignItems:'center',gap:1}}><DragIndicator fontSize="small"/>{dragged.label}</Paper>:null}</DragOverlay></DndContext></>}
 </AppPageContainer>;
}
export default AccessPolicyBoard;
