import editions from '../../../public/receipts/central-november-open/editions.json';
import type {PlayerReceipt} from '../receipts/playerReceipts';
export function studioEdition(receipt?:PlayerReceipt){
 const edition=editions.find(e=>e.slug===receipt?.slug);if(!edition)return undefined;
 return{kind:edition.kind as 'singles'|'doubles',photo:'photo'in edition?import.meta.env.BASE_URL+'receipts/central-november-open/'+edition.photo:undefined};
}
