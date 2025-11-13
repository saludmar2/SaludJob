import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getFirestore, doc, onSnapshot, collection, query, serverTimestamp, setDoc, updateDoc, getDoc, where } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { setLogLevel } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

setLogLevel('debug');

const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = JSON.parse(typeof __firebase_config !== 'undefined' ? __firebase_config : '{}');
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;

let app, db, auth;
let userId = null;
let isAuthReady = false;
let isPublicView = true;
let publicUnsubscribe = null;
let photoBase64 = null;
let proofBase64 = null;

const ADMIN_PASSWORD = "admin44";
const COLLECTION_PATH = `artifacts/${appId}/public/data/health_profiles`;

const authStatusEl = document.getElementById('auth-status');
const profilesListEl = document.getElementById('profiles-list');
const profileForm = document.getElementById('profile-form');
const submitButton = document.getElementById('submit-button');
const spinner = document.getElementById('spinner');
const messageBox = document.getElementById('message-box');
const userIdDisplay = document.getElementById('user-id-display');
const currentUserIdEl = document.getElementById('current-user-id');
const loadingProfilesEl = document.getElementById('loading-profiles');

const publicViewEl = document.getElementById('public-view');
const adminViewEl = document.getElementById('admin-view');
const adminToggleBtn = document.getElementById('admin-toggle');
const adminProfilesListEl = document.getElementById('admin-profiles-list');
const loadingAdminProfilesEl = document.getElementById('loading-admin-profiles');
const adminUserIdDisplay = document.getElementById('admin-user-id-display');
const adminActionMessageEl = document.getElementById('admin-action-message');
const adminPasswordEl = document.getElementById('admin-password');

const roleFilterEl = document.getElementById('role-filter');
const upgradeButton = document.getElementById('upgrade-button');
const upgradeStatusText = document.getElementById('upgrade-status-text');

const photoFileEl = document.getElementById('photoFile');
const photoStatusEl = document.getElementById('photo-status');

const paymentModal = document.getElementById('payment-modal');
const paymentProofForm = document.getElementById('payment-proof-form');
const proofFileEl = document.getElementById('proofFile');
const proofStatusEl = document.getElementById('proof-status');
const submitProofButton = document.getElementById('submit-proof-button');
const proofSpinner = document.getElementById('proof-spinner');
const paymentModalContent = document.querySelector('#payment-modal > div');

const featuredProfilesEl = document.getElementById('featured-profiles');
const loadingFeaturedEl = document.getElementById('loading-featured');

const toggleFormButton = document.getElementById('toggle-form-button');
const profileFormContent = document.getElementById('profile-form-content');
const arrowIcon = document.getElementById('arrow-icon');
const formIcon = document.getElementById('form-icon');

let isFormExpanded = false;

function toggleFormVisibility() {
    isFormExpanded = !isFormExpanded;
    if (isFormExpanded) {
        profileFormContent.classList.add('expanded');
        arrowIcon.classList.add('rotate-180');
        formIcon.classList.add('text-green-600');
    } else {
        profileFormContent.classList.remove('expanded');
        arrowIcon.classList.remove('rotate-180');
        formIcon.classList.remove('text-green-600');
    }
}

toggleFormButton.addEventListener('click', toggleFormVisibility);

function readFileAsBase64(file, statusEl, maxSizeBytes) {
    return new Promise((resolve) => {
        if (file.size > maxSizeBytes) {
            statusEl.textContent = '¡Advertencia! La imagen es muy grande. Máximo 1MB.';
            statusEl.classList.remove('text-gray-500', 'text-green-500');
            statusEl.classList.add('text-red-500');
        } else {
            statusEl.textContent = 'Imagen lista para subir.';
            statusEl.classList.remove('text-red-500', 'text-gray-500');
            statusEl.classList.add('text-green-500');
        }

        const reader = new FileReader();
        reader.onload = function (e) {
            resolve(e.target.result);
        };
        reader.onerror = function () {
            resolve(null);
        };
        reader.readAsDataURL(file);
    });
}

photoFileEl.addEventListener('change', async (event) => {
    const file = event.target.files[0];
    photoBase64 = null;
    if (!file) return;
    const MAX_SIZE = 1024 * 1024;
    photoBase64 = await readFileAsBase64(file, photoStatusEl, MAX_SIZE);
});

proofFileEl.addEventListener('change', async (event) => {
    const file = event.target.files[0];
    proofBase64 = null;
    if (!file) return;
    const MAX_SIZE = 1024 * 1024;
    proofBase64 = await readFileAsBase64(file, proofStatusEl, MAX_SIZE);
});

async function initializeFirebase() {
    try {
        if (!firebaseConfig || !firebaseConfig.apiKey) {
            throw new Error("La configuración de Firebase está incompleta o falta la clave API.");
        }

        app = initializeApp(firebaseConfig);
        db = getFirestore(app);
        auth = getAuth(app);
        upgradeButton.disabled = true;
        adminToggleBtn.classList.add('hidden');
        adminPasswordEl.classList.add('hidden');

        authStatusEl.innerHTML = '<span class="text-yellow-200">Conectando...</span>';

        onAuthStateChanged(auth, async (user) => {
            if (user) {
                userId = user.uid;
                isAuthReady = true;
                authStatusEl.innerHTML = `<span class="bg-green-500 px-3 py-1 rounded-full text-xs font-semibold">ONLINE</span>`;
                currentUserIdEl.textContent = userId;
                userIdDisplay.classList.remove('hidden');

                adminToggleBtn.classList.remove('hidden');
                adminPasswordEl.classList.remove('hidden');
                adminUserIdDisplay.textContent = userId;
                upgradeButton.disabled = false;

                upgradeButton.addEventListener('click', openPaymentModal);
                paymentModal.addEventListener('click', closePaymentModal);
                document.querySelector('#payment-proof-form button[type="button"]').addEventListener('click', closePaymentModal);
                paymentModalContent.addEventListener('click', (e) => e.stopPropagation());

                adminToggleBtn.addEventListener('click', toggleAdminView);
                roleFilterEl.addEventListener('change', loadProfiles);

                loadProfiles();
                loadAdminProfiles();
            } else {
                if (initialAuthToken) {
                    await signInWithCustomToken(auth, initialAuthToken);
                } else {
                    await signInAnonymously(auth);
                }
            }
        });
    } catch (error) {
        console.error("Error initializing Firebase:", error);
        authStatusEl.innerHTML = `<span class="bg-red-500 px-3 py-1 rounded-full text-xs font-semibold">ERROR</span>`;
        displayMessage(`Error: ${error.message}`, 'error', messageBox);
        isAuthReady = false;
        auth = null;
        db = null;
    }
}

function openPaymentModal() {
    if (!isAuthReady || !userId || !db) {
        alertMessage("Debe estar autenticado para continuar.", 'error');
        return;
    }
    paymentModal.classList.remove('hidden');
    paymentModal.classList.add('flex', 'show-modal');
}

function closePaymentModal() {
    paymentModal.classList.remove('flex', 'show-modal');
    paymentModal.classList.add('hidden');
    paymentProofForm.reset();
    proofBase64 = null;
    proofStatusEl.textContent = 'La imagen se enviará al administrador para verificación.';
    proofStatusEl.classList.remove('text-red-500', 'text-green-500');
    proofStatusEl.classList.add('text-gray-500');
}

paymentProofForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!isAuthReady || !userId || !db) {
        alertMessage("Error de autenticación.", 'error');
        return;
    }
    if (!proofBase64) {
        alertMessage("Por favor, suba una imagen del comprobante de pago.", 'error');
        return;
    }

    submitProofButton.disabled = true;
    proofSpinner.classList.remove('hidden');
    upgradeStatusText.classList.remove('hidden');
    upgradeStatusText.classList.remove('text-red-800');
    upgradeStatusText.classList.add('text-yellow-800');
    upgradeStatusText.textContent = 'Comprobante enviado. Esperando verificación del administrador...';

    try {
        const userDocRef = doc(db, COLLECTION_PATH, userId);
        const docSnap = await getDoc(userDocRef);

        if (!docSnap.exists()) {
            throw new Error("Primero debe publicar su perfil en la sección superior.");
        }

        await updateDoc(userDocRef, {
            isPaymentPending: true,
            paymentProofUrl: proofBase64,
            proofSubmittedAt: serverTimestamp(),
            isPremium: false,
        });

        closePaymentModal();
        alertMessage("¡Comprobante enviado! Su perfil será destacado una vez que el administrador verifique el pago.", 'success');
        upgradeStatusText.textContent = '¡Comprobante enviado! Su perfil será destacado tras la verificación.';

    } catch (error) {
        console.error("Error al enviar el comprobante:", error);
        alertMessage(`Error: ${error.message}`, 'error');
        upgradeStatusText.textContent = `Error al enviar comprobante: ${error.message}`;
        upgradeStatusText.classList.remove('text-yellow-800');
        upgradeStatusText.classList.add('text-red-800');
    } finally {
        submitProofButton.disabled = false;
        proofSpinner.classList.add('hidden');
        proofBase64 = null;
    }
});

function toggleAdminView() {
    const password = adminPasswordEl.value;
    if (isPublicView) {
        if (password !== ADMIN_PASSWORD) {
            alertMessage("Contraseña de administrador incorrecta.", 'error');
            adminPasswordEl.value = '';
            return;
        }
    }

    isPublicView = !isPublicView;
    adminPasswordEl.value = '';

    if (isPublicView) {
        publicViewEl.classList.remove('hidden');
        adminViewEl.classList.add('hidden');
        adminToggleBtn.textContent = 'Ir a Panel de Administración';
        loadProfiles();
    } else {
        publicViewEl.classList.add('hidden');
        adminViewEl.classList.remove('hidden');
        adminToggleBtn.textContent = 'Volver a Vista Pública';
        loadAdminProfiles();
    }
}

function displayMessage(message, type, targetEl) {
    targetEl.textContent = message;
    targetEl.classList.remove('hidden', 'bg-green-100', 'bg-red-100', 'text-green-700', 'text-red-700', 'bg-purple-100', 'text-purple-700');

    if (type === 'success') {
        targetEl.classList.add('bg-green-100', 'text-green-700');
    } else if (type === 'error') {
        targetEl.classList.add('bg-red-100', 'text-red-700');
    } else if (type === 'info') {
        targetEl.classList.add('bg-purple-100', 'text-purple-700');
    }

    setTimeout(() => targetEl.classList.add('hidden'), 5000);
}

function alertMessage(message, type) {
    displayMessage(message, type, messageBox);
}

function adminAlert(message, type) {
    displayMessage(message, type, adminActionMessageEl);
}

profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!isAuthReady || !userId || !db) {
        alertMessage("Aún no está autenticado o la base de datos no está lista. Espere un momento.", 'error');
        return;
    }

    submitButton.disabled = true;
    spinner.classList.remove('hidden');

    const name = document.getElementById('name').value.trim();
    const role = document.getElementById('role').value;
    const experience = parseInt(document.getElementById('experience').value, 10);
    const location = document.getElementById('location').value.trim();
    const contact = document.getElementById('contact').value.trim();

    if (!name || !role || isNaN(experience) || !location || !contact) {
        alertMessage("Por favor, complete todos los campos requeridos.", 'error');
        submitButton.disabled = false;
        spinner.classList.add('hidden');
        return;
    }

    const initials = name[0] || 'U';
    const defaultPhotoUrl = `https://placehold.co/100x100/1e40af/ffffff?text=${encodeURIComponent(initials)}`;
    const finalPhotoData = photoBase64 || defaultPhotoUrl;

    try {
        const profileData = {
            userId: userId,
            name: name,
            role: role,
            experience: experience,
            location: location,
            contact: contact,
            photoUrl: finalPhotoData,
            timestamp: serverTimestamp(),
            isApproved: false,
            isPaymentPending: false,
            isPremium: false,
        };

        const userDocRef = doc(db, COLLECTION_PATH, userId);
        await setDoc(userDocRef, profileData, { merge: true });

        alertMessage("¡Perfil publicado con éxito! Pendiente de aprobación del administrador.", 'success');

    } catch (error) {
        console.error("Error al publicar el perfil:", error);
        alertMessage(`Error al publicar el perfil: ${error.message}`, 'error');
    } finally {
        submitButton.disabled = false;
        spinner.classList.add('hidden');
        profileForm.reset();
        photoBase64 = null;
        photoStatusEl.textContent = 'Tamaño máximo recomendado: 1MB.';
        photoStatusEl.classList.remove('text-red-500', 'text-green-500');
        photoStatusEl.classList.add('text-gray-500');

        if (isFormExpanded) {
            toggleFormVisibility();
        }
    }
});

function getDateFromTimestamp(timestamp) {
    if (timestamp === undefined || timestamp === null) return null;
    if (typeof timestamp.toDate === 'function') return timestamp.toDate();
    if (typeof timestamp === 'number') return new Date(timestamp);
    return new Date(timestamp);
}

function getContactLink(contact) {
    const isPhoneNumber = /^\+\d[\d\s-]*\d$/.test(contact.replace(/\s/g, ''));
    if (isPhoneNumber) {
        const cleanedNumber = contact.replace(/[\s-]/g, '').replace('+', '');
        const whatsappUrl = `https://wa.me/${cleanedNumber}`;
        return {
            url: whatsappUrl,
            text: 'Abrir WhatsApp',
            class: 'bg-green-500 text-white font-semibold py-1 px-2 rounded-lg text-xs flex items-center hover:bg-green-600 transition duration-200',
            icon: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" class="mr-1" viewBox="0 0 16 16"><path d="M13.601 2.326A7.854 7.854 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L.05 16l4.207-1.42a7.868 7.868 0 0 0 3.792.827h.005c4.368 0 7.926-3.558 7.93-7.93A7.85 7.85 0 0 0 13.6 2.326zM7.994 14.521a6.442 6.442 0 0 1-3.136-.83l-.213-.122-3.16 1.04-.98-.382L3 12.333a6.417 6.417 0 0 1-1.127-3.625c0-3.53 2.87-6.406 6.401-6.406 1.748 0 3.407.7 4.686 1.84a6.452 6.452 0 0 1 1.74 4.676c-.006 3.53-2.872 6.405-6.405 6.405zm-1.2-3.585c-.28-.138-.516-.205-.724-.205-.208 0-.404.052-.596.223-.19.169-.448.513-.448.83 0 .317.228.613.344.734.116.12.37.182.553.182h.006c.208 0 3.298-1.21 3.98-1.503.682-.293.41-1.092.285-1.282-.125-.19-.387-.293-.652-.266-.266.027-.585.318-.75.508-.165.19-.245.297-.453.056-.208-.242-.69-.533-1.094-.906-.405-.373-.678-.834-.755-1.076-.077-.242-.016-.379.11-.518.126-.14.28-.316.377-.478.097-.161.123-.298.188-.418s.13-.23.194-.36z"/></svg>`
        };
    } else {
        return {
            url: '#',
            text: contact,
            class: 'text-gray-700 font-medium break-all',
            icon: `<svg xmlns="http://www.w3.org/2000/svg" class="mr-1" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><line x1="10" y1="8" x2="10" y2="16"/><line x1="14" y1="8" x2="14" y2="16"/><line x1="3" y1="12" x2="10" y2="12"/><line x1="14" y1="12" x2="21" y2="12"/></svg>`
        };
    }
}

function renderFeaturedProfiles(profiles) {
    loadingFeaturedEl.classList.add('hidden');
    featuredProfilesEl.innerHTML = '';

    const featuredList = profiles.filter(profile => {
        const premiumDate = getDateFromTimestamp(profile.premiumUntil);
        return profile.isApproved && profile.isPremium && premiumDate && (new Date() < premiumDate);
    });

    if (featuredList.length === 0) {
        featuredProfilesEl.innerHTML = '<p class="text-gray-500 text-sm p-4">Actualmente no hay profesionales destacados. ¡Sé el primero en destacarte!</p>';
        return;
    }

    featuredList.forEach(profile => {
        const initials = profile.name ? profile.name[0] : 'U';
        const avatarHtml = profile.photoUrl
            ? `<img src="${profile.photoUrl}" alt="Foto de ${profile.name}" class="h-16 w-16 rounded-full object-cover mx-auto border-4 border-yellow-500 shadow-md">`
            : `<div class="h-16 w-16 rounded-full bg-blue-600 flex items-center justify-center text-2xl font-bold text-white mx-auto border-4 border-yellow-500">${initials}</div>`;

        const cardHtml = `
            <div class="featured-card flex-shrink-0">
                ${avatarHtml}
                <p class="mt-2 text-base font-bold text-gray-900 truncate">${profile.name.split(' ')[0]}</p>
                <p class="text-sm text-blue-600 font-medium">${profile.role}</p>
            </div>
        `;
        featuredProfilesEl.insertAdjacentHTML('beforeend', cardHtml);
    });
}

function renderProfiles(profiles) {
    profilesListEl.innerHTML = '';
    loadingProfilesEl.classList.add('hidden');

    const approvedProfiles = profiles.filter(p => p.isApproved);

    if (approvedProfiles.length === 0) {
        profilesListEl.innerHTML = '<p class="text-gray-500 md:col-span-3 text-center py-10">No se encontraron perfiles aprobados para esta búsqueda.</p>';
        return;
    }

    approvedProfiles.forEach(profile => {
        const date = profile.timestamp ? getDateFromTimestamp(profile.timestamp).toLocaleDateString('es-ES') : 'N/A';

        let premiumUntilDate = getDateFromTimestamp(profile.premiumUntil);
        let isProfilePremium = profile.isPremium && premiumUntilDate && (new Date() < premiumUntilDate);
        let premiumClasses = isProfilePremium ? 'premium-profile border-yellow-400' : 'bg-white border-gray-200';
        let premiumBadge = isProfilePremium ? '<span class="absolute top-0 right-0 bg-yellow-500 text-white text-xs font-bold px-3 py-1 shadow-lg transform translate-x-1/2 -translate-y-1/2 rotate-45">⭐ PREMIUM</span>' : '';

        const initials = profile.name ? profile.name[0] : 'U';
        const avatarHtml = profile.photoUrl
            ? `<img src="${profile.photoUrl}" alt="Foto de ${profile.name}" class="h-16 w-16 rounded-full object-cover border-4 border-blue-500 shadow-md" onerror="this.onerror=null;this.src='https://placehold.co/100x100/1e40af/ffffff?text=${initials}';">`
            : `<div class="h-16 w-16 rounded-full bg-blue-600 flex items-center justify-center text-2xl font-bold text-white border-4 border-blue-500">${initials}</div>`;

        const contactInfo = getContactLink(profile.contact);

        const contactElement = (contactInfo.url !== '#')
            ? `<a href="${contactInfo.url}" target="_blank" class="${contactInfo.class} ml-2">${contactInfo.icon} ${contactInfo.text}</a>`
            : `<span class="${contactInfo.class} ml-2">${contactInfo.icon}${contactInfo.text}</span>`;

        const cardHtml = `
            <div class="card-profile p-6 rounded-xl shadow-lg border ${premiumClasses}" data-profile-id="${profile.id}">
                ${premiumBadge}
                <div class="flex items-center space-x-4 mb-4">
                    ${avatarHtml}
                    <h3 class="text-xl font-bold text-gray-900">${profile.name}</h3>
                </div>
                <div class="space-y-3 text-gray-700 text-sm">
                    <p class="flex items-center">
                        <span class="font-semibold w-24 text-blue-600">ROL:</span>
                        <span class="bg-blue-100 text-blue-800 text-sm font-bold px-3 py-1 rounded-full">${profile.role}</span>
                    </p>
                    <p class="flex items-center">
                        <span class="font-semibold w-24">Experiencia:</span> ${profile.experience} años
                    </p>
                    <p class="flex items-center">
                        <span class="font-semibold w-24">Ubicación:</span> ${profile.location}
                    </p>
                    <p class="flex items-center justify-between">
                        <span class="font-semibold w-24">Contacto:</span>
                        ${contactElement}
                    </p>
                </div>
                <div class="mt-5 pt-4 border-t border-gray-100 flex justify-between items-center">
                    <p class="text-xs text-gray-500">Publicado el: ${date}</p>
                    ${isProfilePremium ? `<p class="text-xs font-semibold text-yellow-700">Destacado hasta: ${premiumUntilDate.toLocaleDateString('es-ES')}</p>` : ''}
                </div>
            </div>
        `;
        profilesListEl.insertAdjacentHTML('beforeend', cardHtml);
    });
}

function renderAdminProfiles(profiles) {
    adminProfilesListEl.innerHTML = '';
    loadingAdminProfilesEl.classList.add('hidden');

    if (profiles.length === 0) {
        adminProfilesListEl.innerHTML = '<p class="text-gray-500 text-center py-10">No hay perfiles publicados.</p>';
        return;
    }

    profiles.sort((a, b) => {
        if (a.isPaymentPending && !b.isPaymentPending) return -1;
        if (!a.isPaymentPending && b.isPaymentPending) return 1;

        if (a.isApproved === false && b.isApproved === true) return -1;
        if (a.isApproved === true && b.isApproved === false) return 1;

        const aTimestamp = a.timestamp ? getDateFromTimestamp(a.timestamp).getTime() : 0;
        const bTimestamp = b.timestamp ? getDateFromTimestamp(b.timestamp).getTime() : 0;
        return bTimestamp - aTimestamp;
    });

    profiles.forEach(profile => {
        const premiumDate = getDateFromTimestamp(profile.premiumUntil);
        const isExpired = profile.isPremium && premiumDate && (new Date() > premiumDate);
        const isActive = profile.isPremium && premiumDate && (new Date() < premiumDate);

        let approvalStatusText;
        if (profile.isPaymentPending) {
            approvalStatusText = `<span class="bg-purple-100 text-purple-700 text-xs font-bold px-2 py-1 rounded">⚠️ PAGO PENDIENTE DE VERIFICACIÓN</span>`;
        } else if (profile.isApproved) {
            approvalStatusText = `<span class="bg-green-100 text-green-700 text-xs font-bold px-2 py-1 rounded">✅ APROBADO</span>`;
        } else {
            approvalStatusText = `<span class="bg-red-100 text-red-700 text-xs font-bold px-2 py-1 rounded">❌ PENDIENTE DE REVISIÓN</span>`;
        }

        const premiumStatusText = isActive
            ? `<span class="bg-yellow-100 text-yellow-700 text-xs font-semibold px-2 py-1 rounded ml-2">PREMIUM ACTIVO</span>`
            : isExpired
            ? `<span class="bg-gray-100 text-gray-700 text-xs font-semibold px-2 py-1 rounded ml-2">PREMIUM EXPIRADO</span>`
            : profile.isApproved
            ? `<span class="bg-gray-100 text-gray-700 text-xs font-semibold px-2 py-1 rounded ml-2">PREMIUM NORMAL</span>`
            : '';

        let approvalButtons = '';
        if (!profile.isApproved && !profile.isPaymentPending) {
            approvalButtons = `
                <button class="admin-action-btn bg-green-500 hover:bg-green-600 text-white font-semibold py-2 px-4 rounded-lg text-sm transition duration-200" 
                    data-id="${profile.id}" data-action="approve">✅ Aceptar Perfil</button>
                <button class="admin-action-btn bg-red-500 hover:bg-red-600 text-white font-semibold py-2 px-4 rounded-lg text-sm transition duration-200" 
                    data-id="${profile.id}" data-action="reject">❌ Rechazar Perfil</button>
            `;
        }

        let paymentButtons = '';
        if (profile.isPaymentPending) {
            paymentButtons = `
                <button class="admin-action-btn bg-green-500 hover:bg-green-600 text-white font-semibold py-2 px-4 rounded-lg text-sm transition duration-200" 
                    data-id="${profile.id}" data-action="approve-payment">✅ Aprobar Pago (Activar 7 Días)</button>
                <button class="admin-action-btn bg-red-500 hover:bg-red-600 text-white font-semibold py-2 px-4 rounded-lg text-sm transition duration-200" 
                    data-id="${profile.id}" data-action="reject-payment">❌ Rechazar Pago</button>
            `;
        }

        const premiumButtons = profile.isApproved && !profile.isPaymentPending
            ? `
                <button class="admin-action-btn bg-yellow-600 hover:bg-yellow-700 text-white font-semibold py-2 px-4 rounded-lg text-sm transition duration-200" 
                    data-id="${profile.id}" data-action="extend">Extender Premium (30 Días)</button>
                <button class="admin-action-btn ${isActive ? 'bg-red-500 hover:bg-red-600' : 'bg-gray-500 hover:bg-gray-600'} text-white font-semibold py-2 px-4 rounded-lg text-sm transition duration-200" 
                    data-id="${profile.id}" data-action="revoke">${isActive ? 'Revocar Premium' : 'Desactivar Pago'}</button>
            `
            : '';

        const proofHtml = profile.isPaymentPending && profile.paymentProofUrl
            ? `
                <div class="mt-3 p-3 bg-purple-50 rounded-lg border border-purple-200 w-full">
                    <p class="font-semibold text-purple-800 mb-2">Comprobante Subido:</p>
                    <img src="${profile.paymentProofUrl}" alt="Comprobante de Pago" class="w-full max-w-xs rounded-lg shadow-md border-2 border-purple-300">
                </div>
              `
            : '';

        const adminCardHtml = `
            <div class="bg-white p-4 rounded-xl shadow-lg flex flex-col justify-between items-start space-y-3 border-l-4 ${profile.isPaymentPending ? 'border-purple-500' : profile.isApproved ? 'border-green-500' : 'border-red-500'}">
                <div class="flex-1 min-w-0 w-full">
                    <p class="text-lg font-bold text-gray-900">${profile.name} <span class="text-sm font-normal text-gray-500">(${profile.role})</span></p>
                    <p class="text-sm text-gray-600 truncate">ID Usuario: ${profile.userId}</p>
                    <div class="mt-2 flex items-center">
                        ${approvalStatusText}
                        ${premiumStatusText}
                    </div>
                    ${proofHtml}
                </div>
                <div class="flex flex-wrap gap-2 pt-2 border-t border-gray-100 w-full">
                    ${paymentButtons}
                    ${approvalButtons}
                    ${premiumButtons}
                </div>
            </div>
        `;
        adminProfilesListEl.insertAdjacentHTML('beforeend', adminCardHtml);
    });

    document.querySelectorAll('.admin-action-btn').forEach(button => {
        button.addEventListener('click', (e) => {
            const profileId = e.currentTarget.getAttribute('data-id');
            const action = e.currentTarget.getAttribute('data-action');
            handleAdminAction(profileId, action);
        });
    });
}

async function handleAdminAction(profileId, action) {
    if (!isAuthReady || !userId || !db) {
        adminAlert("Error: La base de datos no está lista o no está autenticado.", 'error');
        return;
    }

    const profileRef = doc(db, COLLECTION_PATH, profileId);

    try {
        if (action === 'approve') {
            await updateDoc(profileRef, {
                isApproved: true,
                approvedAt: serverTimestamp(),
                approvedByAdmin: userId
            });
            adminAlert(`Perfil ${profileId} APROBADO. Ya es visible al público.`, 'success');
        } else if (action === 'reject') {
            await updateDoc(profileRef, {
                isApproved: false,
                isPremium: false,
                isPaymentPending: false,
                rejectedAt: serverTimestamp(),
                rejectedByAdmin: userId
            });
            adminAlert(`Perfil ${profileId} RECHAZADO y ocultado de la vista pública.`, 'error');
        } else if (action === 'approve-payment') {
            const sevenDaysInMs = 7 * 24 * 60 * 60 * 1000;
            const newPremiumUntil = new Date(new Date().getTime() + sevenDaysInMs);

            await updateDoc(profileRef, {
                isPaymentPending: false,
                isApproved: true,
                isPremium: true,
                premiumUntil: newPremiumUntil.getTime(),
                paymentVerifiedAt: serverTimestamp()
            });
            adminAlert(`Pago APROBADO. Perfil ${profileId} activado como Premium por 7 días.`, 'success');
        } else if (action === 'reject-payment') {
            await updateDoc(profileRef, {
                isPaymentPending: false,
                paymentProofUrl: null,
                paymentRejectedAt: serverTimestamp()
            });
            adminAlert(`Pago RECHAZADO para el perfil ${profileId}. El perfil mantiene su estado de aprobación.`, 'error');
        } else if (action === 'extend') {
            const now = new Date();
            const thirtyDaysInMs = 30 * 24 * 60 * 60 * 1000;
            const docSnap = await getDoc(profileRef);
            let baseTime = now.getTime();

            if (docSnap.exists() && docSnap.data().premiumUntil) {
                const currentPremiumUntil = getDateFromTimestamp(docSnap.data().premiumUntil);
                if (currentPremiumUntil.getTime() > now.getTime()) {
                    baseTime = currentPremiumUntil.getTime();
                }
            }

            const newPremiumUntil = new Date(baseTime + thirtyDaysInMs);
            await updateDoc(profileRef, {
                isPremium: true,
                premiumUntil: newPremiumUntil.getTime(),
                premiumApprovedByAdmin: userId,
                premiumAppliedAt: serverTimestamp()
            });
            adminAlert(`Premium de ${profileId} extendido exitosamente hasta el ${newPremiumUntil.toLocaleDateString('es-ES')}.`, 'success');
        } else if (action === 'revoke') {
            await updateDoc(profileRef, {
                isPremium: false,
                premiumUntil: new Date().getTime(),
                premiumRevokedByAdmin: userId
            });
            adminAlert(`Premium de ${profileId} revocado/desactivado.`, 'error');
        }

        loadProfiles();
        loadAdminProfiles();

    } catch (error) {
        console.error(`Error al realizar la acción '${action}' en el perfil ${profileId}:`, error);
        adminAlert(`Error al gestionar el perfil: ${error.message}`, 'error');
    }
}

function loadProfiles() {
    if (!db || !isAuthReady) return;

    if (publicUnsubscribe) {
        publicUnsubscribe();
        publicUnsubscribe = null;
    }

    const filterValue = roleFilterEl.value;
    let q = collection(db, COLLECTION_PATH);

    if (filterValue) {
        q = query(q, where('role', '==', filterValue), where('isApproved', '==', true));
    } else {
        q = query(q, where('isApproved', '==', true));
    }

    loadingProfilesEl.classList.remove('hidden');
    profilesListEl.innerHTML = '';

    publicUnsubscribe = onSnapshot(q, (snapshot) => {
        const profiles = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));

        profiles.sort((a, b) => {
            const aPremiumDate = getDateFromTimestamp(a.premiumUntil);
            const bPremiumDate = getDateFromTimestamp(b.premiumUntil);
            const aIsActive = a.isPremium && aPremiumDate && (new Date() < aPremiumDate);
            const bIsActive = b.isPremium && bPremiumDate && (new Date() < bPremiumDate);

            if (aIsActive && !bIsActive) return -1;
            if (!aIsActive && bIsActive) return 1;

            const aTimestamp = a.timestamp ? getDateFromTimestamp(a.timestamp).getTime() : 0;
            const bTimestamp = b.timestamp ? getDateFromTimestamp(b.timestamp).getTime() : 0;

            return bTimestamp - aTimestamp;
        });

        if (isPublicView) {
            renderFeaturedProfiles(profiles);
            renderProfiles(profiles);
        }
    }, (error) => {
        console.error("Error al escuchar perfiles públicos con filtro:", error);
        loadingProfilesEl.textContent = `Error al cargar perfiles: ${error.message}`;
        loadingProfilesEl.classList.remove('hidden');
    });
}

function loadAdminProfiles() {
    if (!db) return;

    const q = query(collection(db, COLLECTION_PATH));

    onSnapshot(q, (snapshot) => {
        const profiles = snapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
        }));

        if (!isPublicView) {
            renderAdminProfiles(profiles);
        }
    }, (error) => {
        console.error("Error al escuchar perfiles de administrador:", error);
        loadingAdminProfilesEl.textContent = "Error al cargar perfiles de administrador.";
        loadingAdminProfilesEl.classList.remove('hidden');
    });
}

window.onload = initializeFirebase;