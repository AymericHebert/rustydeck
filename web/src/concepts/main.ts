import { mount } from 'svelte'
import '../deck/tokens.css'
import Concepts from './Concepts.svelte'
import { pages } from './plan.ts'

mount(Concepts, { target: document.body, props: { pages } })
