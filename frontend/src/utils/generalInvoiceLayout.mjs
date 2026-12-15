// Read-only documents and print preserve these columns. Editable entry adds code and subtotal columns.
export const generalInvoiceColumns=[
 {key:'row',width:40},{key:'description',width:280},{key:'quantity',width:90,numeric:true},
 {key:'unit',width:100},{key:'currency',width:70},
 {key:'price',width:120,numeric:true},{key:'vat',width:70,numeric:true},
 {key:'tax',width:110,numeric:true},{key:'total',width:120,numeric:true},
];
