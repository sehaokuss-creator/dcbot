document.addEventListener('DOMContentLoaded', () => {
    // API URL
    // Eğer site bilgisayarda çalışıyorsa localhost'a, Vercel'de çalışıyorsa Render'a bağlanır.
    // DİKKAT: Render'da botunuzu kurduktan sonra aşağıdaki "https://RENDER_LINKINIZ_BURAYA_GELECEK.onrender.com" kısmını SİLİP kendi linkinizi yazın.
    const BACKEND_URL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' 
        ? 'http://localhost:3000' 
        : 'https://RENDER_LINKINIZ_BURAYA_GELECEK.onrender.com';
        
    const API_BASE = `${BACKEND_URL}/api`;
    
    // Socket.io
    const socket = io(BACKEND_URL);

    // State
    let currentGuildId = null;
    let currentChannelId = null;

    // Elements - Login
    const loginScreen = document.getElementById('login-screen');
    const loginForm = document.getElementById('login-form');
    const tokenInput = document.getElementById('bot-token');
    const loginBtn = document.getElementById('login-btn');
    const loginError = document.getElementById('login-error');

    // Elements - Dashboard
    const dashboardScreen = document.getElementById('dashboard-screen');
    const serverList = document.getElementById('server-list');
    const channelList = document.getElementById('channel-list');
    const botAvatar = document.getElementById('bot-avatar');
    const botUsername = document.getElementById('bot-username');
    const logoutBtn = document.getElementById('logout-btn');
    
    const selectedServerName = document.getElementById('selected-server-name');
    const selectedChannelName = document.getElementById('selected-channel-name');
    
    const chatEmptyState = document.getElementById('chat-empty-state');
    const messagesContainer = document.getElementById('messages-container');
    const messageForm = document.getElementById('message-form');
    const messageContent = document.getElementById('message-content');

    // Elements - Voice
    const chatArea = document.getElementById('chat-area');
    const voiceArea = document.getElementById('voice-area');
    const channelIcon = document.getElementById('channel-icon');
    const btnVoiceJoin = document.getElementById('btn-voice-join');
    const btnVoiceLeave = document.getElementById('btn-voice-leave');
    const voiceStatus = document.getElementById('voice-status');

    // --- Authentication ---
    
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const token = tokenInput.value.trim();
        if (!token) return;

        loginBtn.disabled = true;
        loginBtn.innerHTML = 'Bağlanıyor...';
        loginError.textContent = '';

        try {
            const res = await fetch(`${API_BASE}/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token })
            });

            const data = await res.json();

            if (res.ok && data.success) {
                botAvatar.src = data.avatar;
                botUsername.textContent = data.username;
                
                showScreen(dashboardScreen);
                fetchServers();
            } else {
                loginError.textContent = data.error || 'Giriş başarısız.';
            }
        } catch (err) {
            loginError.textContent = 'Sunucuya bağlanılamadı. Uygulamanın çalıştığından emin olun.';
        } finally {
            loginBtn.disabled = false;
            loginBtn.innerHTML = 'Giriş Yap';
        }
    });

    logoutBtn.addEventListener('click', async () => {
        try {
            await fetch(`${API_BASE}/logout`, { method: 'POST' });
        } catch(e) {}
        
        tokenInput.value = '';
        resetDashboard();
        showScreen(loginScreen);
    });

    // --- Socket.io Listeners ---
    socket.on('newMessage', (msg) => {
        // Gelen mesaj şu anki kanala aitse, ekrana ekle
        if (msg.channelId === currentChannelId) {
            renderMessage(msg);
            scrollToBottom();
        }
    });

    // --- Dashboard Functions ---

    async function fetchServers() {
        serverList.innerHTML = '<div class="empty-state">Yükleniyor...</div>';
        
        try {
            const res = await fetch(`${API_BASE}/guilds`);
            const guilds = await res.json();
            
            if (!res.ok) throw new Error(guilds.error);
            
            serverList.innerHTML = '';
            
            if (guilds.length === 0) {
                serverList.innerHTML = '<div class="empty-state">Bot hiçbir sunucuda bulunmuyor.</div>';
                return;
            }

            guilds.forEach(guild => {
                const el = document.createElement('div');
                el.className = 'server-item';
                el.innerHTML = `
                    <img src="${guild.icon}" alt="${guild.name}" class="server-icon" onerror="this.src='https://cdn.discordapp.com/embed/avatars/1.png'">
                    <span class="server-name" title="${guild.name}">${guild.name}</span>
                `;
                el.addEventListener('click', () => {
                    document.querySelectorAll('.server-item').forEach(i => i.classList.remove('active'));
                    el.classList.add('active');
                    
                    selectedServerName.textContent = guild.name;
                    currentGuildId = guild.id;
                    fetchChannels(guild.id);
                    resetActionPanel();
                });
                serverList.appendChild(el);
            });
            
        } catch (err) {
            serverList.innerHTML = `<div class="empty-state error-msg">Hata: ${err.message}</div>`;
        }
    }

    async function fetchChannels(guildId) {
        channelList.innerHTML = '<div class="empty-state">Yükleniyor...</div>';
        
        try {
            const res = await fetch(`${API_BASE}/channels/${guildId}`);
            const channels = await res.json();
            
            if (!res.ok) throw new Error(channels.error);
            
            channelList.innerHTML = '';
            
            if (channels.length === 0) {
                channelList.innerHTML = '<div class="empty-state">Kanal bulunamadı.</div>';
                return;
            }

            channels.forEach(channel => {
                const el = document.createElement('div');
                el.className = 'channel-item';
                // Ses kanalı için hoparlör ikonu (SVG) veya text, metin için #
                const isVoice = channel.type === 'voice';
                const prefix = isVoice ? '🔊' : '#';
                
                el.innerHTML = `<span style="margin-right: 6px; opacity: 0.5;">${prefix}</span> ${channel.name}`;
                
                el.addEventListener('click', () => {
                    document.querySelectorAll('.channel-item').forEach(i => i.classList.remove('active'));
                    el.classList.add('active');
                    
                    selectedChannelName.textContent = channel.name;
                    currentChannelId = channel.id;
                    channelIcon.textContent = prefix;

                    if (isVoice) {
                        enableVoicePanel();
                    } else {
                        enableChatPanel(channel.name);
                        fetchMessages(channel.id);
                    }
                });
                channelList.appendChild(el);
            });
            
        } catch (err) {
            channelList.innerHTML = `<div class="empty-state error-msg">Hata: ${err.message}</div>`;
        }
    }

    async function fetchMessages(channelId) {
        messagesContainer.innerHTML = '<div class="empty-state">Mesajlar yükleniyor...</div>';
        
        try {
            const res = await fetch(`${API_BASE}/messages/${channelId}`);
            const messages = await res.json();
            
            if (!res.ok) throw new Error(messages.error);
            
            messagesContainer.innerHTML = '';
            
            if (messages.length === 0) {
                messagesContainer.innerHTML = '<div class="empty-state">Bu kanalda henüz hiç mesaj yok.</div>';
                return;
            }

            messages.forEach(msg => {
                renderMessage(msg);
            });
            
            // Render bittikten sonra en alta kaydır
            setTimeout(scrollToBottom, 50);
            
        } catch (err) {
            messagesContainer.innerHTML = `<div class="empty-state error-msg">Mesajlar yüklenemedi: ${err.message}</div>`;
        }
    }

    // --- Voice Functions ---
    btnVoiceJoin.addEventListener('click', async () => {
        if (!currentChannelId || !currentGuildId) return;
        btnVoiceJoin.disabled = true;
        voiceStatus.textContent = 'Bağlanıyor...';
        voiceStatus.className = 'status-msg';

        try {
            const res = await fetch(`${API_BASE}/voice/join`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ channelId: currentChannelId, guildId: currentGuildId })
            });
            const data = await res.json();
            if (res.ok && data.success) {
                voiceStatus.textContent = 'Başarıyla bağlanıldı!';
                voiceStatus.classList.add('success-text');
                btnVoiceJoin.classList.add('hidden');
                btnVoiceLeave.classList.remove('hidden');
            } else {
                throw new Error(data.error);
            }
        } catch(err) {
            voiceStatus.textContent = err.message;
            voiceStatus.classList.add('error-text');
        } finally {
            btnVoiceJoin.disabled = false;
        }
    });

    btnVoiceLeave.addEventListener('click', async () => {
        if (!currentGuildId) return;
        btnVoiceLeave.disabled = true;
        voiceStatus.textContent = 'Ayrılıyor...';
        voiceStatus.className = 'status-msg';

        try {
            const res = await fetch(`${API_BASE}/voice/leave`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ guildId: currentGuildId })
            });
            const data = await res.json();
            if (res.ok && data.success) {
                voiceStatus.textContent = 'Kanaldan ayrılındı.';
                voiceStatus.classList.add('success-text');
                btnVoiceLeave.classList.add('hidden');
                btnVoiceJoin.classList.remove('hidden');
            } else {
                throw new Error(data.error);
            }
        } catch(err) {
            voiceStatus.textContent = err.message;
            voiceStatus.classList.add('error-text');
        } finally {
            btnVoiceLeave.disabled = false;
        }
    });

    // --- Messaging ---

    messageForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const content = messageContent.value.trim();
        if (!content || !currentChannelId) return;

        // Mesaj gönderilirken input'u temizle
        messageContent.value = '';

        try {
            const res = await fetch(`${API_BASE}/message`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ channelId: currentChannelId, content })
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Mesaj gönderilemedi.');
            }
        } catch (err) {
            console.error(err);
            alert(err.message);
        }
    });

    // --- Rendering & Utilities ---

    function renderMessage(msg) {
        // Eğer boş durum mesajı varsa kaldır
        const emptyState = messagesContainer.querySelector('.empty-state');
        if (emptyState) emptyState.remove();

        const date = new Date(msg.timestamp);
        const timeString = date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        const botTag = msg.author.isBot ? '<span class="message-bot-tag">Bot</span>' : '';
        
        const msgEl = document.createElement('div');
        msgEl.className = 'message';
        msgEl.innerHTML = `
            <img src="${msg.author.avatar}" alt="Avatar" class="message-avatar">
            <div>
                <div class="message-header">
                    <span class="message-author">${msg.author.username}</span>
                    ${botTag}
                    <span class="message-timestamp">${timeString}</span>
                </div>
                <div class="message-content">${escapeHTML(msg.content)}</div>
            </div>
        `;
        
        messagesContainer.appendChild(msgEl);
    }

    function scrollToBottom() {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }

    function showScreen(screenEl) {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        screenEl.classList.add('active');
    }

    function resetDashboard() {
        serverList.innerHTML = '';
        currentGuildId = null;
        selectedServerName.textContent = 'Sunucu Seçin';
        resetChannelsPanel();
        resetActionPanel();
    }

    function resetChannelsPanel() {
        channelList.innerHTML = '<div class="empty-state">Sol menüden bir sunucu seçin.</div>';
    }

    function resetActionPanel() {
        currentChannelId = null;
        selectedChannelName.textContent = 'Kanal Seçin';
        channelIcon.textContent = '#';
        chatArea.classList.remove('hidden');
        voiceArea.classList.add('hidden');
        
        chatEmptyState.classList.remove('hidden');
        messagesContainer.classList.add('hidden');
        messageForm.classList.add('hidden');
        messageContent.value = '';
        messagesContainer.innerHTML = '';
    }

    function enableChatPanel(channelName) {
        chatArea.classList.remove('hidden');
        voiceArea.classList.add('hidden');
        chatEmptyState.classList.add('hidden');
        messagesContainer.classList.remove('hidden');
        messageForm.classList.remove('hidden');
        messageContent.placeholder = `#${channelName} kanalına mesaj gönder...`;
        messageContent.focus();
    }

    function enableVoicePanel() {
        chatArea.classList.add('hidden');
        voiceArea.classList.remove('hidden');
        voiceStatus.textContent = '';
        // Reset buttons assuming not connected, ideally should check if already connected
        btnVoiceJoin.classList.remove('hidden');
        btnVoiceLeave.classList.add('hidden');
    }

    // Güvenlik için HTML etiketlerini kaçış dizisine çevirir
    function escapeHTML(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
});
