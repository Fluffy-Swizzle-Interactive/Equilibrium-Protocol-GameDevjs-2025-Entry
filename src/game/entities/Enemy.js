export class Enemy {
    constructor(scene, x, y, isBoss = false, fromPool = false) {
        this.scene = scene;
        this.isBoss = isBoss;
        this.active = true;
        
        // Initialize enemy properties based on type
        this.initProperties();
        
        // Create visual representation if not using pooling
        if (!fromPool) {
            this.createVisuals(x, y);
            
            // Add to scene's enemy group
            scene.enemies.add(this.graphics);
            
            // Connect enemy object to its graphics object
            this.graphics.parentEnemy = this;
            
            // Create health bar for bosses
            if (isBoss) {
                this.createHealthBar();
            }
        }
    }
    
    /**
     * Reset an enemy for reuse from the pool
     * @param {number} x - X position to reset to
     * @param {number} y - Y position to reset to
     * @param {object} options - Optional configuration
     */
    reset(x, y, options = {}) {
        // Set active state
        this.active = true;
        
        // Apply options
        if (options.isBoss !== undefined) {
            this.isBoss = options.isBoss;
        }
        
        // Reinitialize properties
        this.initProperties();
        
        // Create or reposition visuals
        if (!this.graphics) {
            this.createVisuals(x, y);
            
            // Add to scene's enemy group if not already there
            if (this.scene.enemies && !this.scene.enemies.contains(this.graphics)) {
                this.scene.enemies.add(this.graphics);
            }
            
            // Connect enemy object to its graphics object
            this.graphics.parentEnemy = this;
        } else {
            this.graphics.setPosition(x, y);
            this.graphics.setSize(this.size, this.size);
            this.graphics.setFillStyle(this.color);
            this.graphics.setActive(true);
            this.graphics.setVisible(true);
        }
        
        // Create or update health bar for bosses
        if (this.isBoss) {
            // Always destroy old health bars if they exist to prevent duplicates
            this.cleanupHealthBar();
            
            // Now create a fresh health bar
            this.createHealthBar();
        }
    }
    
    /**
     * Clean up any existing health bar elements
     * Used when resetting a boss from the pool or when a boss dies
     */
    cleanupHealthBar() {
        if (this.healthBar) {
            this.healthBar.destroy();
            this.healthBar = null;
        }
        if (this.healthBarBg) {
            this.healthBarBg.destroy(); 
            this.healthBarBg = null;
        }
    }
    
    /**
     * Initialize enemy properties based on type (boss or regular)
     */
    initProperties() {
        if (this.isBoss) {
            // Boss properties
            this.speed = 0.3; // Slower but more powerful
            this.size = 50; // Larger size
            this.color = 0xff0000; // Red color
            this.health = 10000; // Boss health
            this.baseHealth = 10000; // For health bar calculations
        } else {
            // Regular enemy properties
            this.speed = 0.5; // Movement speed
            this.size = 15; // Size of the enemy square
            this.color = 0x00ff00; // Green color
            this.health = 10; // Standard health
            this.baseHealth = 10; // For health bar calculations
        }
    }
    
    /**
     * Create the visual representation of the enemy
     * @param {number} x - Initial x position
     * @param {number} y - Initial y position
     */
    createVisuals(x, y) {
        // Create the visual representation (square)
        this.graphics = this.scene.add.rectangle(x, y, this.size, this.size, this.color);
    }
    
    /**
     * Manage the health bar for boss enemies
     * @param {boolean} create - Whether to create a new health bar or update an existing one
     */
    manageHealthBar(create = false) {
        if (!this.isBoss) return;
        
        if (create) {
            const barWidth = this.size * 2;
            const barHeight = 5;
            const barY = this.graphics.y - this.size - 10;
            
            // Background bar (black)
            this.healthBarBg = this.scene.add.rectangle(
                this.graphics.x, 
                barY, 
                barWidth, 
                barHeight, 
                0x000000
            ).setDepth(100);
            
            // Health bar (red)
            this.healthBar = this.scene.add.rectangle(
                this.graphics.x - barWidth/2, 
                barY, 
                barWidth, 
                barHeight, 
                0xff0000
            ).setOrigin(0, 0.5).setDepth(101);
        } else {
            // Update health bar position
            this.healthBarBg.x = this.graphics.x;
            this.healthBarBg.y = this.graphics.y - this.size - 10;
            
            // Update health bar width based on remaining health percentage
            const healthPercent = this.health / this.baseHealth;
            const barWidth = this.size * 2;
            this.healthBar.width = barWidth * healthPercent;
            this.healthBar.x = this.graphics.x - barWidth/2;
            this.healthBar.y = this.graphics.y - this.size - 10;
        }
    }
    
    createHealthBar() {
        this.manageHealthBar(true);
    }
    
    updateHealthBar() {
        this.manageHealthBar(false);
    }
    
    /**
     * Update enemy position and behavior each frame
     */
    update() {
        // Skip if not active
        if (!this.active || !this.graphics || !this.graphics.active) {
            return;
        }
        
        const playerPos = this.scene.player.getPosition();
        
        // Move towards player
        this.moveTowardsPlayer(playerPos);
        
        // Check collision with player
        this.checkPlayerCollision(playerPos);
    }
    
    /**
     * Move the enemy towards the player
     * @param {Object} playerPos - The player's position {x, y}
     */
    moveTowardsPlayer(playerPos) {
        // Calculate direction to player
        const dx = playerPos.x - this.graphics.x;
        const dy = playerPos.y - this.graphics.y;
        
        // Normalize the direction
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        if (distance > 0) {
            // Only move if not at the player's position
            const dirX = dx / distance;
            const dirY = dy / distance;
            
            // Move toward player
            this.graphics.x += dirX * this.speed;
            this.graphics.y += dirY * this.speed;
            
            // Update health bar for boss
            if (this.isBoss) {
                this.updateHealthBar();
            }
        }
    }
    
    /**
     * Check if the enemy is colliding with the player
     * @param {Object} playerPos - The player's position {x, y}
     */
    checkPlayerCollision(playerPos) {
        const playerDistance = Phaser.Math.Distance.Between(
            this.graphics.x, this.graphics.y,
            playerPos.x, playerPos.y
        );
        
        // If enemy touches player (sum of radii), player dies
        const playerRadius = this.scene.player.radius;
        if (playerDistance < (this.size/2 + playerRadius)) {
            this.scene.playerDeath();
        }
    }
    
    /**
     * Apply damage to the enemy
     * @param {number} damage - Amount of damage to apply
     */
    takeDamage(damage) {
        // Skip if not active
        if (!this.active || !this.graphics || !this.graphics.active) {
            return;
        }
        
        this.health -= damage;
        
        // Flash the enemy to white to indicate hit
        this.graphics.setFillStyle(0xffffff);
        this.scene.time.delayedCall(100, () => {
            if (this.active && this.graphics && this.graphics.active) {
                this.graphics.setFillStyle(this.color);
            }
        });
        
        // If health depleted, die
        if (this.health <= 0) {
            this.die();
        } else if (this.isBoss) {
            // Update health bar if this is a boss
            this.updateHealthBar();
        }
    }
    
    /**
     * Handle enemy death
     */
    die() {
        // Make inactive
        this.active = false;
        
        // Call the central kill handling method in the Game scene
        if (this.scene.onEnemyKilled) {
            this.scene.onEnemyKilled(this.isBoss);
        }
        
        // Check if boss defeated
        if (this.isBoss) {
            // Clean up health bar properly so it can be recreated when reused
            this.cleanupHealthBar();
            
            // Add special effects for boss defeat
            this.scene.createBossDeathEffect(this.graphics.x, this.graphics.y);
        }
        
        // When using object pooling, we don't destroy the graphics
        // We just make it inactive - the pool manager will handle the rest
        if (this.graphics) {
            this.graphics.setActive(false);
            this.graphics.setVisible(false);
        }
    }
}
