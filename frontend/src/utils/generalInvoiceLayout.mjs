// Read-only documents and print preserve these columns. Editable entry adds code and subtotal columns.
export const generalInvoiceColumns=[
 {key:'row',width:38},{key:'description',width:300},{key:'quantity',width:100,numeric:true},
 {key:'unit',width:80},{key:'currency',width:80},
 {key:'price',width:110,numeric:true},{key:'vat',width:80,numeric:true},
 {key:'tax',width:110,numeric:true},{key:'total',width:130,numeric:true},
];
