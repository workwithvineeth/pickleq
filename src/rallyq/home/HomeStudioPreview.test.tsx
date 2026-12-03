import {fireEvent,render,screen} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {HomeStudioPreview} from './HomeStudioPreview';
const{privateStore,load}=vi.hoisted(()=>({privateStore:vi.fn(),load:vi.fn()}));
vi.mock('../studio/studioProfiles',()=>({searchStudioProfiles:async()=>[{profileId:'profile'}]}));
vi.mock('../private/backend',async()=>({...await vi.importActual('../private/backend'),RallyStudioStore:privateStore,loadPublicPlayer:load}));
it('shows the real public dashboard components without private notes or sample photos',async()=>{
 load.mockResolvedValue({profileId:'profile',playerId:'player',name:'Aster Player',club:'PBC',official:[{id:'m',tournamentId:'t',tournament:'PBC Open',club:'PBC',kind:'singles',stage:'pool',playedOn:'2026-11-28',format:{pointsTo:11,bestOf:1,scoring:'rally'},games:[{a:11,b:8,points:'AABA'}],winner:'A',mySide:'A',me:'player',sideA:[{id:'player',name:'Aster Player'}],sideB:[{id:'other',name:'Rowan Player'}]}],shared:{coachNotes:['PRIVATE NOTE'],practiceResults:[{scoreText:'PRIVATE PRACTICE'}]}});
 const go=vi.fn();render(<HomeStudioPreview go={go}/>);
 expect(await screen.findByRole('heading',{level:2,name:'Aster Player'})).toBeInTheDocument();
 expect(screen.getByRole('heading',{name:'The matches behind the story.'})).toBeInTheDocument();
 expect(screen.queryByRole('heading',{level:1})).toBeNull();expect(screen.queryByText('PRIVATE NOTE')).toBeNull();expect(screen.queryByText('PRIVATE PRACTICE')).toBeNull();expect(privateStore).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('link',{name:'Open public Studio'}));expect(go).toHaveBeenCalledWith('public-player','profile');
});
