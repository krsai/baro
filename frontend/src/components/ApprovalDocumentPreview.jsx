import React from 'react';
import {Box,Typography} from '@mui/material';
import {ApprovalSection} from './ApprovalDialogLayout';
import {approvalPresentationText} from '../utils/approvalPresentation.mjs';

// Render the authorized business snapshot supplied by the review dialog.
export default function ApprovalDocumentPreview({languageCode,children}){
 const text=approvalPresentationText[languageCode]||approvalPresentationText.en;
 return <ApprovalSection data-testid="approval-document-preview"><Box component="details" open data-approval-full-source><Typography component="summary" variant="subtitle2" sx={{cursor:'pointer',color:'text.primary'}}>{text.details}</Typography><Box sx={{pt:1,overflowX:'auto'}}>{children}</Box></Box></ApprovalSection>;
}
