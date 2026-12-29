// --- Skalering av scenen ---
const SCENE_WIDTH = 1168;
const SCENE_HEIGHT = 784;
const NARROW_SCENE_WIDTH = 720;
const BUBBLE_EDGE_GUTTER = 16;
const BUBBLE_MAX_HEIGHT = 460;
const BUBBLE_POINTER_GUTTER = 8;
const PIPE_SWITCH_FALLBACK = 700;
const scene = document.getElementById('scene');
const pipeContainer = document.getElementById('pipeContainer');
const pipeWrappers = [...document.querySelectorAll('.pipe-wrapper')];

let bubblePositionFrame = null;
let bubblePositionTimer = null;
let pipeSwitchTimer = null;
let nextWrapper = null;

function resizeScene() {
    const scaleX = window.innerWidth / SCENE_WIDTH;
    const scaleY = window.innerHeight / SCENE_HEIGHT;
    const scale = Math.max(scaleX, scaleY);

    const scaledWidth = SCENE_WIDTH * scale;
    const scaledHeight = SCENE_HEIGHT * scale;
    const offsetX = (window.innerWidth - scaledWidth) / 2;
    const offsetY = (window.innerHeight - scaledHeight) / 2;

    scene.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
    // Hvor mye av scenens bredde som faktisk er synlig. Rørene og introen
    // holder seg innenfor denne bredden når sidene av scenen blir kuttet.
    const visibleWidth = Math.min(SCENE_WIDTH, window.innerWidth / scale);
    scene.style.setProperty('--visible-width', `${visibleWidth}px`);
    scene.classList.toggle('is-narrow', visibleWidth < NARROW_SCENE_WIDTH);

    scene.style.setProperty('--intro-top', `${Math.max(28, (24 - offsetY) / scale)}px`);

    const openWrapper = pipeWrappers.find((wrapper) => wrapper.classList.contains('is-open'));
    if (openWrapper) scheduleBubblePosition(openWrapper);
}

window.addEventListener('resize', resizeScene);
window.addEventListener('load', resizeScene);
resizeScene();

function resetWrapper(wrapper) {
    wrapper.classList.remove('is-open', 'is-entering', 'is-leaving');
    wrapper.setAttribute('aria-expanded', 'false');

    const bubble = wrapper.querySelector('.speech-bubble');
    if (bubble) {
        bubble.setAttribute('aria-hidden', 'true');
        bubble.style.removeProperty('--bubble-left');
        bubble.style.removeProperty('--bubble-pointer');
        bubble.style.removeProperty('--bubble-top');
        bubble.style.removeProperty('max-width');
        bubble.style.removeProperty('max-height');
    }
}

function positionOpenBubble(wrapper) {
    if (!wrapper.classList.contains('is-open')) return;

    const bubble = wrapper.querySelector('.speech-bubble');
    if (!bubble) return;

    const sceneRect = scene.getBoundingClientRect();
    const sceneScale = sceneRect.width / SCENE_WIDTH;
    if (!sceneScale) return;

    // Begrens boblen ut fra den faktiske skalaen, slik at den også holder seg
    // innenfor smale eller høye nettleservinduer.
    bubble.style.maxWidth = `${Math.max(0, (window.innerWidth - BUBBLE_EDGE_GUTTER * 2) / sceneScale)}px`;
    bubble.style.maxHeight = `${Math.min(
        BUBBLE_MAX_HEIGHT,
        Math.max(0, (window.innerHeight - BUBBLE_EDGE_GUTTER * 2) / sceneScale)
    )}px`;

    const bubbleRect = bubble.getBoundingClientRect();
    if (!bubbleRect.width) return;

    // Forankre boblen i midten og 16 px fra toppen av det synlige vinduet,
    // uavhengig av hvilket rør som åpnes. Verdiene konverteres tilbake til
    // scenens koordinater fordi hele scenen skaleres med CSS transform.
    const wrapperRect = wrapper.getBoundingClientRect();
    const bubbleCenterFromWrapper = (window.innerWidth / 2 - wrapperRect.left) / sceneScale;
    const bubbleTopFromWrapper = (BUBBLE_EDGE_GUTTER - wrapperRect.top) / sceneScale;
    bubble.style.setProperty('--bubble-left', `${bubbleCenterFromWrapper}px`);
    bubble.style.setProperty('--bubble-top', `${bubbleTopFromWrapper}px`);

    // Halen peker mot røret når det er mulig, men holdes innenfor boblen hvis
    // røret selv ligger utenfor den synlige delen av scenen.
    const centeredBubbleRect = bubble.getBoundingClientRect();
    const pointerPercent = ((wrapperRect.left + wrapperRect.width / 2 - centeredBubbleRect.left) / centeredBubbleRect.width) * 100;
    const clampedPointer = Math.min(100 - BUBBLE_POINTER_GUTTER, Math.max(BUBBLE_POINTER_GUTTER, pointerPercent));
    bubble.style.setProperty('--bubble-pointer', `${clampedPointer}%`);
}

function scheduleBubblePosition(wrapper) {
    if (bubblePositionFrame !== null) cancelAnimationFrame(bubblePositionFrame);
    if (bubblePositionTimer !== null) clearTimeout(bubblePositionTimer);

    bubblePositionFrame = requestAnimationFrame(() => {
        bubblePositionFrame = null;
        positionOpenBubble(wrapper);

        // Kjør på nytt etter at størrelsesovergangen er ferdig, slik at også
        // den ferdig utvidede boblen holder seg sentrert.
        bubblePositionTimer = window.setTimeout(() => {
            bubblePositionTimer = null;
            positionOpenBubble(wrapper);
        }, 460);
    });
}

function openPipe(wrapper) {
    // Et bytte er allerede i gang: la jenta dukke ferdig, og åpne det siste
    // røret som ble valgt.
    if (pipeSwitchTimer !== null) {
        nextWrapper = wrapper;
        return;
    }

    const openWrapper = pipeWrappers.find((otherWrapper) => otherWrapper.classList.contains('is-open'));
    if (openWrapper === wrapper) return;
    if (openWrapper) {
        switchPipe(openWrapper, wrapper);
        return;
    }

    showPipe(wrapper);
}

function switchPipe(fromWrapper, toWrapper) {
    const personSlot = fromWrapper.querySelector('.person-slot');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    nextWrapper = toWrapper;
    scene.classList.add('is-switching');
    fromWrapper.classList.remove('is-entering');
    fromWrapper.classList.add('is-leaving');
    fromWrapper.setAttribute('aria-expanded', 'false');

    const finishSwitch = () => {
        const wrapper = nextWrapper;
        clearTimeout(pipeSwitchTimer);
        personSlot.removeEventListener('animationend', handleDuckEnd);
        pipeSwitchTimer = null;
        nextWrapper = null;
        resetWrapper(fromWrapper);
        scene.classList.remove('is-switching');

        if (wrapper) {
            wrapper.classList.add('is-entering');
            showPipe(wrapper);
        } else {
            scene.classList.remove('has-open-bubble');
        }
    };

    const handleDuckEnd = (event) => {
        if (event.animationName === 'person-duck') finishSwitch();
    };

    // Vent til hun faktisk er nede. Timeren er bare en reserve i tilfelle
    // animasjonen er slått av eller blir avbrutt.
    personSlot.addEventListener('animationend', handleDuckEnd);
    pipeSwitchTimer = window.setTimeout(finishSwitch, reduceMotion ? 0 : PIPE_SWITCH_FALLBACK);
}

function showPipe(wrapper) {
    wrapper.classList.add('is-open');
    wrapper.setAttribute('aria-expanded', 'true');

    const bubble = wrapper.querySelector('.speech-bubble');
    if (bubble) bubble.setAttribute('aria-hidden', 'false');

    scene.classList.add('has-open-bubble');
    scheduleBubblePosition(wrapper);
}

function closePipe(wrapper) {
    // Lukkes det midt i et bytte, dukker jenta ferdig uten at et nytt rør åpnes.
    if (pipeSwitchTimer !== null) {
        nextWrapper = null;
        return;
    }

    resetWrapper(wrapper);
    scene.classList.remove('has-open-bubble');
    wrapper.focus({ preventScroll: true });
}

pipeWrappers.forEach((wrapper) => {
    wrapper.addEventListener('click', (event) => {
        if (event.target.closest('.close-button')) return;
        openPipe(wrapper);
    });

    wrapper.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openPipe(wrapper);
        }
    });

    const closeButton = wrapper.querySelector('.close-button');
    closeButton.addEventListener('click', (event) => {
        event.stopPropagation();
        closePipe(wrapper);
    });
});

// Et klikk i selve bakgrunnen lukker et åpent tema.
scene.addEventListener('click', (event) => {
    if (event.target === scene || event.target === pipeContainer) {
        const openWrapper = pipeWrappers.find((wrapper) => wrapper.classList.contains('is-open'));
        if (openWrapper) closePipe(openWrapper);
    }
});

document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;

    const openWrapper = pipeWrappers.find((wrapper) => wrapper.classList.contains('is-open'));
    if (openWrapper) closePipe(openWrapper);
});
