// Espejo de `ParkingReceiptSnapshot` del backend (`src/tickets/entities/parking-receipt.entity.ts`).
// Es lo único que devuelve el endpoint público: nada de usuarios, movimientos ni identificadores
// internos. Si allá se agrega un campo, se agrega acá; no se importa nada del sistema.
export type ParkingReceiptSnapshot = {
  kind: 'ENTRY' | 'EXIT';
  parkingName: string;
  address: string | null;
  // Teléfono de contacto de la empresa (lo carga la plataforma). Ausente en comprobantes anteriores.
  contactPhone?: string | null;
  // Texto libre que el administrador puso al pie (el horario, por ejemplo), tal como estaba al
  // emitirse. Puede tener varios renglones. Ausente en comprobantes anteriores.
  note?: string | null;
  plate: string;
  vehicleType: string;
  entryDay: string | null;
  entryTime: string | null;
  departureDay: string | null;
  departureTime: string | null;
  total: number | null;
  collected: number | null;
};
