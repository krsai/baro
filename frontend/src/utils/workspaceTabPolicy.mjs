export const isOrderShipmentWorkspacePath=path=>/^\/order\/[^/]+\/(?:shipments|shipment-status)$/.test(String(path).split(/[?#]/)[0]);
export const matchesTabReplacement=(path,prefix)=>String(path).startsWith(prefix)&&!(prefix==='/order/'&&isOrderShipmentWorkspacePath(path));
