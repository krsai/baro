import React from 'react';
import OrganizationBoard from './organization/OrganizationBoard';
import {useAuth} from '../../context/AuthContext';

const Organization = ({initialTab} = {}) => {
  const {activeOrgId}=useAuth();
  return <OrganizationBoard key={activeOrgId} initialTab={initialTab}/>;
};

export default Organization;
