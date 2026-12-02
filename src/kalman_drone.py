"""
kalman_drone.py — GPS + IMU Kalman filter for drone speed-run telemetry.

Why this exists: a top-speed claim is only as good as its measurement.
GPS position alone is noisy (~1.5 m) and slow (10 Hz); an accelerometer is
fast (200 Hz) but drifts. A Kalman filter fuses the two and produces a
velocity estimate smooth enough to call a top speed honestly.

Model (1-D, along-track), state x = [position, velocity]:
    predict:  x' = F x + B a_imu     (IMU acceleration is the control input)
    update:   GPS position and, when the receiver provides it, GPS
              Doppler velocity correct the prediction.

Approach follows Roger Labbe, "Kalman and Bayesian Filters in Python"
(CC BY 4.0) — https://github.com/rlabbe/Kalman-and-Bayesian-Filters-in-Python
(chapters 4-6: g-h filters -> Kalman filter design).

Run the demo:  python3 kalman_drone.py
It simulates a drag-limited speed run, corrupts the truth with realistic
GPS/IMU noise, and prints true vs. estimated top speed.
"""

import numpy as np


class SpeedKalmanFilter:
    """Kalman filter fusing IMU acceleration (input) with GPS fixes."""

    def __init__(self, dt, gps_pos_std=1.5, gps_vel_std=0.4, imu_std=0.6):
        self.dt = dt
        self.x = np.zeros(2)                       # pos, vel
        self.P = np.diag([gps_pos_std**2, 4.0])
        self.F = np.array([[1, dt],
                           [0, 1]])
        self.B = np.array([0.5 * dt * dt, dt])
        # process noise comes from the noisy IMU input itself
        q = imu_std**2
        self.Q = q * np.array([[dt**4 / 4, dt**3 / 2],
                               [dt**3 / 2, dt**2]])
        self.R_pos = gps_pos_std**2
        self.R_vel = gps_vel_std**2

    def predict(self, imu_accel):
        self.x = self.F @ self.x + self.B * imu_accel
        self.P = self.F @ self.P @ self.F.T + self.Q

    def update_gps(self, pos=None, vel=None):
        """Apply whichever GPS measurements arrived this step."""
        for z, idx, r in ((pos, 0, self.R_pos), (vel, 1, self.R_vel)):
            if z is None:
                continue
            H = np.zeros((1, 2)); H[0, idx] = 1.0
            y = z - (H @ self.x)[0]
            S = (H @ self.P @ H.T)[0, 0] + r
            K = (self.P @ H.T) / S
            self.x = self.x + (K.flatten() * y)
            self.P = (np.eye(2) - K @ H) @ self.P

    @property
    def velocity_kmh(self):
        return self.x[1] * 3.6


def simulate_speed_run(seed=7):
    """Truth model: thrust-limited acceleration against quadratic drag."""
    rng = np.random.default_rng(seed)
    dt = 0.005                                   # 200 Hz IMU
    t_max, v_top = 14.0, 52.0                    # prop pitch-speed ceiling, m/s
    mass, thrust, cd_a = 1.05, 62.0, 0.0078      # kg, N, Cd*A (m^2)
    steps = int(t_max / dt)
    pos, vel = 0.0, 0.0
    kf = SpeedKalmanFilter(dt)
    est_top, true_top = 0.0, 0.0
    gps_every = int(0.1 / dt)                    # GPS at 10 Hz
    for i in range(steps):
        drag = 0.5 * 1.225 * cd_a * vel * abs(vel)
        accel = (thrust * max(0.0, 1 - vel / v_top) - drag) / mass
        vel += accel * dt
        pos += vel * dt
        true_top = max(true_top, vel)
        imu = accel + rng.normal(0, 0.6)
        kf.predict(imu)
        if i % gps_every == 0:
            kf.update_gps(pos=pos + rng.normal(0, 1.5),
                          vel=vel + rng.normal(0, 0.4))
        est_top = max(est_top, kf.x[1])
    return true_top * 3.6, est_top * 3.6


if __name__ == "__main__":
    true_kmh, est_kmh = simulate_speed_run()
    print(f"True top speed (simulation):      {true_kmh:6.1f} km/h")
    print(f"Kalman-estimated top speed:       {est_kmh:6.1f} km/h")
    print(f"Estimation error:                 {abs(est_kmh - true_kmh):6.2f} km/h")
