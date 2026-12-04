import {fireEvent,render,screen} from '@testing-library/react';
import {expect,it} from 'vitest';
import type {OfficialMatch} from '../../club/playerStudio';
import {StudioReplay} from './StudioReplay';
import {StudioFinishBadge} from './StudioV3Sections';
const match:OfficialMatch={id:'v3',tournamentId:'event',tournament:'Cedar Open',club:'Cedar',kind:'singles',stage:'pool',playedOn:'2026-11-28',format:{pointsTo:11,scoring:'rally'},games:[{a:3,b:1,points:'ABAA',mode:'rally'}],winner:'A',mySide:'A',me:'p',sideA:[{id:'p',name:'Aster Sample'}],sideB:[{id:'o',name:'Cedar Sample'}]};
it('uses a truthful finish label with the complete V3 mark',()=>{const {container}=render(<StudioFinishBadge event="Central Open" finish="Quarter-final"/>);expect(screen.getByLabelText('Central Open · Quarter-finalist')).toBeInTheDocument();expect(container.querySelector('svg path[d="M28 50H72"]')).toBeInTheDocument();});
it('keeps DNA selection, momentum score and the Q replay on the same recorded rally',()=>{render(<StudioReplay match={match}/>);fireEvent.click(screen.getByRole('button',{name:'Rally 2 · Opponent won · scoring point'}));expect(screen.getByRole('slider',{name:'Replay recorded match'})).toHaveValue('2');expect(screen.getByText('Rally 2 · Opponent scored · 1–1')).toBeInTheDocument();fireEvent.change(screen.getByRole('slider'),{target:{value:'4'}});expect(screen.getByText('Rally 4 · You scored · 3–1')).toBeInTheDocument();});
it('does not fabricate a momentum sequence from a final score',()=>{render(<StudioReplay match={{...match,games:[{a:3,b:1}]}}/>);expect(screen.queryByRole('slider')).toBeNull();expect(screen.getByText('Final score only. No rally sequence was captured for this match.')).toBeInTheDocument();});
