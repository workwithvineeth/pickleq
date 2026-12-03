import {fireEvent,render,screen} from '@testing-library/react';
import {beforeEach,expect,it,vi} from 'vitest';
import {StudioProfileFinder} from './StudioProfileFinder';
const{lookup}=vi.hoisted(()=>({lookup:vi.fn()}));
vi.mock('./studioProfiles',async()=>({...await vi.importActual('./studioProfiles'),lookupDuprProfile:lookup}));
beforeEach(()=>lookup.mockResolvedValue({profileId:'existing',name:'Aster Sample',public:true,mine:false,claimed:false,canClaim:false}));
it('offers an existing profile and sends the visitor to verification rather than claiming from the ID',async()=>{const go=vi.fn();render(<StudioProfileFinder go={go}/>);fireEvent.change(screen.getByLabelText('Find my Studio by DUPR ID'),{target:{value:' abc123 '}});fireEvent.click(screen.getByRole('button',{name:'Find my profile'}));expect(await screen.findByText('Aster Sample')).toBeInTheDocument();expect(lookup).toHaveBeenCalledExactlyOnceWith('ABC123');expect(go).not.toHaveBeenCalled();fireEvent.click(screen.getByRole('button',{name:'Claim this profile'}));expect(go).toHaveBeenCalledExactlyOnceWith('club-claim','profile.existing');});
