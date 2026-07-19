const { Client, GatewayIntentBits } = require('discord.js');
const express = require('express');
const cors = require('cors');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*' }
});

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let botClient = null;

// Bot ile giriş yap
app.post('/api/login', async (req, res) => {
    const { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Lütfen bir bot tokeni girin.' });

    if (botClient) {
        botClient.destroy();
    }

    botClient = new Client({
        intents: [
            GatewayIntentBits.Guilds,
            GatewayIntentBits.GuildMessages,
            GatewayIntentBits.MessageContent
        ]
    });

    try {
        await new Promise((resolve, reject) => {
            botClient.once('ready', resolve);
            botClient.login(token).catch(reject);
            
            // Timeout in case ready event never fires
            setTimeout(() => reject(new Error('Discord connection timeout')), 10000);
        });
        
        // Dinleyici: Yeni mesaj geldiğinde Web UI'a ilet
        botClient.on('messageCreate', (message) => {
            io.emit('newMessage', {
                id: message.id,
                channelId: message.channelId,
                content: message.content,
                author: {
                    id: message.author.id,
                    username: message.author.username,
                    avatar: message.author.displayAvatarURL() || 'https://cdn.discordapp.com/embed/avatars/0.png',
                    isBot: message.author.bot
                },
                timestamp: message.createdTimestamp
            });
        });

        res.json({ 
            success: true, 
            username: botClient.user.username, 
            avatar: botClient.user.displayAvatarURL() || 'https://cdn.discordapp.com/embed/avatars/0.png'
        });
    } catch (error) {
        console.error("Giriş hatası:", error);
        if (botClient) botClient.destroy();
        botClient = null;
        res.status(401).json({ success: false, error: 'Giriş başarısız: Geçersiz Token veya API hatası.' });
    }
});

// Tüm sunucuları listele
app.get('/api/guilds', async (req, res) => {
    if (!botClient || !botClient.isReady()) return res.status(401).json({ error: 'Bot bağlı değil.' });
    
    const guilds = botClient.guilds.cache.map(g => ({
        id: g.id,
        name: g.name,
        icon: g.iconURL() || 'https://cdn.discordapp.com/embed/avatars/1.png'
    }));
    res.json(guilds);
});

// Seçilen sunucudaki kanalları listele (Metin ve Ses)
app.get('/api/channels/:guildId', async (req, res) => {
    if (!botClient || !botClient.isReady()) return res.status(401).json({ error: 'Bot bağlı değil.' });
    
    try {
        const guild = await botClient.guilds.fetch(req.params.guildId);
        const channels = guild.channels.cache
            .filter(c => c.isTextBased() || c.isVoiceBased())
            .map(c => ({
                id: c.id,
                name: c.name,
                type: c.isVoiceBased() ? 'voice' : 'text'
            }))
            .sort((a, b) => {
                if (a.type !== b.type) return a.type === 'text' ? -1 : 1;
                return a.name.localeCompare(b.name);
            });
            
        res.json(channels);
    } catch (error) {
        res.status(500).json({ error: 'Kanallar alınamadı.' });
    }
});

// Geçmiş mesajları getir
app.get('/api/messages/:channelId', async (req, res) => {
    if (!botClient || !botClient.isReady()) return res.status(401).json({ error: 'Bot bağlı değil.' });

    try {
        const channel = await botClient.channels.fetch(req.params.channelId);
        if (!channel.isTextBased()) return res.status(400).json({ error: 'Metin kanalı değil.' });

        const messages = await channel.messages.fetch({ limit: 50 });
        const formattedMessages = messages.map(m => ({
            id: m.id,
            content: m.content,
            author: {
                id: m.author.id,
                username: m.author.username,
                avatar: m.author.displayAvatarURL() || 'https://cdn.discordapp.com/embed/avatars/0.png',
                isBot: m.author.bot
            },
            timestamp: m.createdTimestamp
        })).reverse(); // En eski mesaj üstte olsun diye ters çeviriyoruz

        res.json(formattedMessages);
    } catch (error) {
        console.error("Mesajları çekerken hata:", error);
        res.status(500).json({ error: 'Mesajlar yüklenemedi.' });
    }
});

// Belirtilen kanala mesaj gönder
app.post('/api/message', async (req, res) => {
    if (!botClient || !botClient.isReady()) return res.status(401).json({ error: 'Bot bağlı değil.' });
    
    const { channelId, content } = req.body;
    if (!channelId || !content) return res.status(400).json({ error: 'Kanal ID ve içerik gerekli.' });
    
    try {
        const channel = await botClient.channels.fetch(channelId);
        if (!channel.isTextBased()) return res.status(400).json({ error: 'Seçilen kanal metin kanalı değil.' });
        
        await channel.send(content);
        res.json({ success: true });
    } catch (error) {
        console.error("Mesaj gönderme hatası:", error);
        res.status(500).json({ error: 'Mesaj gönderilemedi: ' + error.message });
    }
});

// (Slash komutu endpointi resmi kütüphanede çalışmayacağı için kaldırıldı)

const { joinVoiceChannel, getVoiceConnection } = require('@discordjs/voice');

// Ses kanalına katıl
app.post('/api/voice/join', async (req, res) => {
    if (!botClient || !botClient.isReady()) return res.status(401).json({ error: 'Bot bağlı değil.' });
    
    const { channelId, guildId } = req.body;
    if (!channelId || !guildId) return res.status(400).json({ error: 'Kanal ID ve Sunucu ID gerekli.' });
    
    try {
        const channel = await botClient.channels.fetch(channelId);
        if (!channel.isVoiceBased()) return res.status(400).json({ error: 'Seçilen kanal ses kanalı değil.' });
        
        const connection = joinVoiceChannel({
            channelId: channel.id,
            guildId: channel.guild.id,
            adapterCreator: channel.guild.voiceAdapterCreator,
        });

        res.json({ success: true });
    } catch (error) {
        console.error("Ses kanalına bağlanma hatası:", error);
        res.status(500).json({ error: 'Ses kanalına bağlanılamadı: ' + error.message });
    }
});

// Ses kanalından ayrıl
app.post('/api/voice/leave', async (req, res) => {
    if (!botClient || !botClient.isReady()) return res.status(401).json({ error: 'Bot bağlı değil.' });
    
    const { guildId } = req.body;
    if (!guildId) return res.status(400).json({ error: 'Sunucu ID gerekli.' });
    
    try {
        const connection = getVoiceConnection(guildId);
        if (connection) {
            connection.destroy();
            res.json({ success: true });
        } else {
            res.status(400).json({ error: 'Bot zaten hiçbir ses kanalında değil.' });
        }
    } catch (error) {
        res.status(500).json({ error: 'Ayrılırken hata oluştu: ' + error.message });
    }
});

// Çıkış yap
app.post('/api/logout', (req, res) => {
    if (botClient) {
        botClient.destroy();
        botClient = null;
    }
    res.json({ success: true });
});

// Socket.io bağlantıları
io.on('connection', (socket) => {
    console.log('Bir web istemcisi bağlandı:', socket.id);
});

const PORT = process.env.PORT || 3000;
if (process.env.NODE_ENV !== 'production') {
    server.listen(PORT, () => {
        console.log(`Sunucu http://localhost:${PORT} adresinde çalışıyor...`);
    });
}

module.exports = app;
