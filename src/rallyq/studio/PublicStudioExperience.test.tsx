import {fireEvent,render,screen,within} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {PublicStudioExperience} from './PublicStudioExperience';
const{privateStore}=vi.hoisted(()=>({privateStore:vi.fn()}));
vi.mock('../useHome',async()=>({...await vi.importActual('../useHome'),useHome:()=>({signedIn:false,staff:false,route:'club-signin'})}));
vi.mock('../private/backend',async()=>({...await vi.importActual('../private/backend'),RallyStudioStore:privateStore,loadPublicPlayer:async()=>({profileId:'90000000-0000-4000-8000-000000000001',playerId:'90000000-0000-4000-8000-000000000001',name:'Alex Sample',club:'Cedar',claimed:true,official:[{id:'official',tournamentId:'event',tournament:'Cedar Open',club:'Cedar',kind:'singles',stage:'pool',playedOn:'2026-11-28',format:{pointsTo:3,bestOf:1,scoring:'rally'},games:[{a:3,b:1,points:'ABAA'}],winner:'A',mySide:'A',me:'p',sideA:[{id:'p',name:'Alex Sample'}],sideB:[{id:'o',name:'Rowan Sample'}]}],shared:{coachNotes:['PRIVATE NOTE MUST NOT APPEAR'],practiceResults:[{scoreText:'Private practice'}]}})}));
it('renders the approved public experience without loading a private account or exposing private controls',async()=>{
 HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 render(<PublicStudioExperience playerId="90000000-0000-4000-8000-000000000001" go={vi.fn()}/>);
 expect(await screen.findByRole('heading',{name:'Alex Sample'})).toBeInTheDocument();
 const nav=screen.getByRole('navigation',{name:'Player Studio'});
 expect(within(nav).getByRole('link',{name:'Results'})).toBeInTheDocument();expect(within(nav).queryByRole('link',{name:'Practice'})).toBeNull();
 expect(screen.queryByLabelText('Your reflection')).toBeNull();expect(screen.queryByText('PRIVATE NOTE MUST NOT APPEAR')).toBeNull();expect(screen.queryByText('Private practice')).toBeNull();expect(privateStore).not.toHaveBeenCalled();
 expect(screen.getByRole('heading',{name:'Put it on your story, Alex.'})).toBeInTheDocument();expect(screen.getByRole('heading',{name:'My first chapter.'})).toBeInTheDocument();
 fireEvent.click(screen.getByText('v Rowan Sample',{selector:'.v3-journey strong'}));
 fireEvent.click(screen.getByRole('button',{name:'Open match replay'}));
 expect(await screen.findByRole('dialog',{name:'Match v Rowan Sample'})).toBeInTheDocument();expect(screen.queryByRole('button',{name:'Keep my private note'})).toBeNull();
});
